// Service worker לאפליקציית ההורים בלבד.
// שומר במטמון רק את שלד העמוד והלוגואים — לעולם לא נתונים אישיים,
// לא תשובות מהשרת ולא בקשות POST. הרשת קודמת למטמון, כדי שעדכוני
// האתר ומצב פתיחה/סגירה של הרישום יגיעו מיד.
//
// תזכורות גם כשהאפליקציה סגורה: הדפדפן מעיר את ה־service worker
// בבדיקה תקופתית ברקע (Periodic Background Sync, אנדרואיד עם
// אפליקציה מותקנת), והוא שולח תזכורת על אירוע שהגיע זמנו —
// בלי שההורה פתח את האפליקציה. רשימת האירועים זהה לזו שבדף.
var CACHE = 'parents-shell-v23';
var REMIND_CACHE = 'parents-reminders-v1';
var SHELL = [
  'index.html',
  'manifest.json',
  'icon-192.png',
  'icon-512.png',
  'logo-main.jpeg',
  'logo-secondary.jpg',
  'hero-boy.jpg',
  'hero-girl.jpg',
  'hero-boat.jpg',
  'hero-lego.jpg',
  'rebbe.jpg',
  'step-boy.jpg',
  'step-girl.jpg',
  'step-boat.jpg',
  'step-lego.jpg',
  'anthem.mp3',
  'ringtone.mp3'
];

// זהה ל־PARENT_EVENTS שבדף: id, date, remindDays, title
var REMINDER_EVENTS = [
  {id:'internal-open', date:'2026-12-29', remindDays:0, title:'פתיחת הרישום הפנימי בגני חב״ד'},
  {id:'city-open', date:'2027-01-10', remindDays:7, title:'פתיחת הרישום באתר עיריית נתניה'},
  {id:'city-close', date:'2027-01-30', remindDays:2, title:'סגירת הרישום בעיריית נתניה'},
  {id:'placement', date:'2027-04-01', remindDays:0, title:'תחילת השיבוץ בפועל לגנים'},
  {id:'after-discount', date:'2027-05-29', remindDays:14, title:'אחרון למחיר צהרון מוזל ומובטח מקום'},
  {id:'card-update', date:'2027-07-01', remindDays:14, title:'אחרון לעדכון כרטיס אשראי ועדכון המזכירות'},
  {id:'school-open', date:'2027-09-01', remindDays:7, title:'פתיחת שנת הלימודים תשפ״ח'},
  {id:'after-open', date:'2027-09-05', remindDays:7, title:'תחילת הצהרון לגילאי 3–4'}
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      // שלד קודם; קבצי השמע גדולים, נשמרים בנפרד בלי לעכב את ההתקנה
      var shell = SHELL.filter(function (f) { return f.slice(-4) !== '.mp3'; });
      return c.addAll(shell).then(function () {
        return Promise.all(SHELL.filter(function (f) { return f.slice(-4) === '.mp3'; })
          .map(function (f) { return c.add(f).catch(function () {}); }));
      });
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        // מטמון התזכורות נשמר בין גרסאות, כדי לא לשלוח תזכורת פעמיים
        return (k === CACHE || k === REMIND_CACHE) ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
      .then(function () { return checkReminders(); })
  );
});

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  // רק בקשות GET מאותו מקור, ורק קבצי שלד מוכרים. כל השאר — רשת בלבד, בלי מטמון.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  var file = url.pathname.split('/').pop() || 'index.html';
  if (SHELL.indexOf(file) === -1) return;
  // בקשות טווח של נגן השמע הולכות ישר לרשת, כדי לא לשבור את הניגון
  if (e.request.headers.get('range')) return;
  e.respondWith(
    fetch(e.request).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      return res;
    }).catch(function () {
      return caches.match(e.request);
    })
  );
});

// ===== תזכורות ברקע =====
function todayInIsrael() {
  // תאריך היום בישראל, גם אם הטלפון בחו״ל
  try {
    var parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(new Date());
    var m = parts.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
  } catch (e) {}
  var now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

function daysUntil(dateStr) {
  var p = dateStr.split('-');
  var target = Date.UTC(+p[0], +p[1] - 1, +p[2]);
  return Math.round((target - todayInIsrael()) / 86400000);
}

function fmtDate(dateStr) {
  var p = dateStr.split('-');
  return p[2] + '/' + p[1] + '/' + p[0];
}

function readState() {
  return caches.open(REMIND_CACHE).then(function (c) {
    return c.match('reminders-state.json').then(function (res) {
      if (!res) return {shown: {}, scheduled: {}};
      return res.json().catch(function () { return {shown: {}, scheduled: {}}; });
    });
  }).catch(function () { return {shown: {}, scheduled: {}}; });
}

function writeState(state) {
  return caches.open(REMIND_CACHE).then(function (c) {
    return c.put('reminders-state.json', new Response(JSON.stringify(state), {
      headers: {'Content-Type': 'application/json'}
    }));
  }).catch(function () {});
}

function checkReminders() {
  if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
    return Promise.resolve(0);
  }
  return readState().then(function (state) {
    state.shown = state.shown || {};
    state.scheduled = state.scheduled || {};
    var jobs = [];
    REMINDER_EVENTS.forEach(function (ev) {
      var days = daysUntil(ev.date);
      if (days < 0 || days > Math.max(ev.remindDays, 0)) return;
      var stage = days === 0 ? 'day' : 'early';
      var key = ev.id + ':' + stage;
      if (state.shown[key] || state.scheduled[key]) return;
      state.shown[key] = new Date().toISOString();
      var when = days === 0 ? 'היום'
        : days === 1 ? 'מחר'
        : days === 2 ? 'בעוד יומיים'
        : 'בעוד ' + days + ' ימים';
      jobs.push(self.registration.showNotification('גני חב״ד נתניה', {
        body: ev.title + ' — ' + fmtDate(ev.date) + ', ' + when + '.',
        icon: 'icon-192.png',
        badge: 'icon-192.png',
        tag: 'rishum-' + key,
        dir: 'rtl',
        lang: 'he',
        // צליל רינגטון גני חב״ד: דפדפן שתומך ישמיע אותו; כשהאפליקציה
        // פתוחה הדף משמיע אותו בעצמו. כשהיא סגורה לגמרי הטלפון קובע
        // את הצליל מהגדרות ההתראות שלו.
        sound: 'ringtone.mp3',
        vibrate: [200, 100, 200],
        silent: false,
        data: {url: 'index.html?from=reminder'}
      }).catch(function () {}));
    });
    return Promise.all(jobs).then(function () {
      return writeState(state).then(function () {
        if (!jobs.length) return 0;
        // אם האפליקציה פתוחה, הדף משמיע את רינגטון גני חב״ד
        return self.clients.matchAll({type: 'window', includeUncontrolled: true})
          .then(function (list) {
            list.forEach(function (c) { c.postMessage({type: 'reminder-shown'}); });
            return jobs.length;
          }).catch(function () { return jobs.length; });
      });
    });
  });
}

// הדפדפן מעיר אותנו ברקע, גם כשהאפליקציה סגורה
self.addEventListener('periodicsync', function (e) {
  if (e.tag === 'parent-reminders') e.waitUntil(checkReminders());
});
self.addEventListener('sync', function (e) {
  if (e.tag === 'parent-reminders') e.waitUntil(checkReminders());
});

// הדף מבקש בדיקה מיידית, או מסמן תזכורות שתוזמנו מראש בדפדפן
self.addEventListener('message', function (e) {
  var data = e.data || {};
  if (data.type === 'check-reminders') {
    e.waitUntil(checkReminders());
  } else if (data.type === 'mark-scheduled' && Array.isArray(data.keys)) {
    e.waitUntil(readState().then(function (state) {
      state.scheduled = state.scheduled || {};
      data.keys.forEach(function (k) { state.scheduled[k] = true; });
      return writeState(state);
    }));
  }
});

// מוכן גם לתזכורות משרת בעתיד (Web Push), אם יחובר שרת כזה
self.addEventListener('push', function (e) {
  var title = 'גני חב״ד נתניה';
  var body = 'יש תזכורת חדשה באפליקציית ההורים.';
  try {
    var data = e.data ? e.data.json() : null;
    if (data) { title = data.title || title; body = data.body || body; }
  } catch (err) {
    try { if (e.data) body = e.data.text() || body; } catch (err2) {}
  }
  e.waitUntil(self.registration.showNotification(title, {
    body: body,
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    dir: 'rtl',
    lang: 'he',
    sound: 'ringtone.mp3',
    vibrate: [200, 100, 200],
    silent: false,
    data: {url: 'index.html?from=reminder'}
  }).then(function () {
    return self.clients.matchAll({type: 'window', includeUncontrolled: true});
  }).then(function (list) {
    list.forEach(function (c) { c.postMessage({type: 'reminder-shown'}); });
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var target = (e.notification.data && e.notification.data.url) || 'index.html?from=reminder';
  e.waitUntil(
    self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if ('focus' in list[i]) {
          list[i].postMessage({type: 'play-ringtone'});
          return list[i].focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});
