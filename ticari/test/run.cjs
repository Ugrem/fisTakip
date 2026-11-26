const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const fs = require('fs'), path = require('path');
const WEB = require('path').join(__dirname,'../web'), LAND = require('path').join(__dirname,'../landing');
const mock = fs.readFileSync(require('path').join(__dirname,'mock-supabase.js'), 'utf8');
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
async function page(browser, root, url, mockCfg, vp) {
  const ctx = await browser.newContext({ viewport: vp || { width: 390, height: 844 } });
  const p = await ctx.newPage(); const errs = [];
  await p.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }); Notification.requestPermission = async () => 'denied'; } catch {} });
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::|service ?worker|fetching the script/i.test(m.text())) errs.push('console: ' + m.text()); });
  await p.route('**/*', async (r) => {
    const u = new URL(r.request().url());
    if (u.hostname === 'cdn.jsdelivr.net') return r.fulfill({ contentType: 'application/javascript', body: `window.__MOCK=${JSON.stringify(mockCfg || {})};` + mock });
    if (u.hostname === 'app.test') { let f = path.join(root, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname));
      if (fs.existsSync(f)) return r.fulfill({ contentType: types[path.extname(f)] || 'text/plain', body: fs.readFileSync(f) }); return r.fulfill({ status: 404, body: '' }); }
    return r.abort();
  });
  await p.goto('https://app.test' + url); await p.waitForTimeout(700);
  return { p, errs, ctx };
}
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  // 1) Landing
  { const { p, errs } = await page(b, LAND, '/', {}, { width: 1280, height: 900 });
    ok(errs.length === 0, 'landing: JS hatası yok ' + errs.join(' | '));
    ok(await p.locator('a:has-text("Kayıt ol")').first().getAttribute('href') === 'https://app.ALANADIN.com/?kayit=1', 'landing: Kayıt ol linki');
    ok(await p.locator('nav a:has-text("Giriş yap")').count() === 1, 'landing: Giriş yap butonu');
    ok((await p.textContent('#proAmt')).includes('11'), 'landing: yıllık 11$');
    await p.click('#tMonth'); ok((await p.textContent('#proAmt')).includes('15'), 'landing: aylık 15$');
    for (const id of ['amac','nasil','kazanc','guven','fiyat','sss']) ok(await p.locator('#' + id).count() === 1, 'landing: bölüm #' + id);
    await p.screenshot({ path: '/tmp/landing.png', fullPage: true }); }
  // 2) Çıkış yapmış → kayıt akışı
  { const { p, errs } = await page(b, WEB, '/?kayit=1', {});
    ok(await p.isVisible('#authView'), 'auth: giriş ekranı görünür');
    ok((await p.textContent('#authBtn')).includes('Kayıt'), 'auth: ?kayit=1 kayıt modunu açar');
    await p.fill('#email', 'yeni@x.com'); await p.fill('#password', 'abc'); await p.click('#authBtn');
    ok((await p.textContent('#authMsg')).includes('8 karakter'), 'auth: zayıf şifre reddedilir');
    await p.fill('#password', 'abcdef12'); await p.click('#authBtn');
    ok((await p.textContent('#authMsg')).includes('onayla'), 'auth: onay kutusu zorunlu');
    await p.check('#consent'); await p.click('#authBtn'); await p.waitForTimeout(200);
    ok((await p.textContent('#authMsg')).includes('onay linki'), 'auth: onay maili mesajı');
    const calls = await p.evaluate(() => __calls.filter(c => c[0] === 'signUp' || c[0] === 'signIn').map(c => c[0]));
    ok(JSON.stringify(calls) === '["signUp"]', 'auth: kayıttan sonra otomatik giriş denenmez ' + calls);
    await p.click('#resend'); await p.waitForTimeout(100);
    ok(await p.evaluate(() => __calls.some(c => c[0] === 'resend')), 'auth: tekrar gönder çalışır');
    await p.click('#forgot'); await p.waitForTimeout(100);
    ok(await p.evaluate(() => __calls.some(c => c[0] === 'reset')), 'auth: şifremi unuttum');
    ok(errs.length === 0, 'auth: JS hatası yok ' + errs.join(' | ')); }
  // 2b) Onaylanmamış e-posta ile giriş hatası
  { const { p } = await page(b, WEB, '/', { loginError: 'Email not confirmed' });
    await p.fill('#email', 'a@x.com'); await p.fill('#password', 'abcdef12'); await p.click('#authBtn'); await p.waitForTimeout(200);
    ok((await p.textContent('#authMsg')).includes('onaylamadın'), 'auth: onaysız e-posta uyarısı'); }
  // 3) Giriş yapmış ücretsiz kullanıcı
  { const { p, errs } = await page(b, WEB, '/', { loggedIn: true });
    await p.waitForTimeout(1500);
    ok(await p.isVisible('#appView'), 'app: panel açıldı');
    ok((await p.textContent('#kTotal')).includes('6.240'), 'app: toplam harcama');
    ok(await p.locator('#repBtn').count() === 1, 'app: aylık özet butonu');
    await p.click('#repBtn'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => !document.querySelector('#v-settings').classList.contains('hidden')), 'app: ücretsiz → özet butonu Pro sayfasına yönlendirir');
    ok((await p.textContent('#credAvail')).trim() === '13', 'app: kalan kredi 13');
    ok(await p.locator('#buyYearly').count() === 1 && await p.locator('#buyMonthly').count() === 1, 'app: yıllık/aylık satın al butonları');
    ok((await p.textContent('#buyYearly')).includes('11 $') && (await p.textContent('#buyYearly')).includes('%27'), 'app: yıllık 11$ %27 indirim');
    ok((await p.textContent('#planCard')).includes('132 $'), 'app: yıllık toplam 132$');
    ok(await p.locator('#pushBtn').count() === 1 && await p.locator('#deleteBtn').count() === 1 && await p.locator('#exportBtn').count() === 1, 'app: bildirim/sil/indir');
    ok(await p.locator('#shCard').count() === 1, 'app: ortak havuz kartı');
    ok(await p.locator('text=Yönetim paneli').count() === 0, 'app: admin linki normal kullanıcıda yok');
    ok(errs.length === 0, 'app: JS hatası yok ' + errs.join(' | '));
    await p.screenshot({ path: '/tmp/settings.png', fullPage: true }); }
  // 3b) Pro kullanıcı: özet açılır
  { const { p, errs } = await page(b, WEB, '/', { loggedIn: true, rpc: { my_credits: { plan: 'pro', billing: 'yearly', status: 'canceled', period_end: '2027-01-01', monthly_allowance: 100, monthly_used: 40, bonus: 5, available: 65, resets_at: '2026-12-01' } } });
    await p.waitForTimeout(1500); await p.click('#repBtn'); await p.waitForTimeout(800);
    ok(await p.isVisible('#report'), 'pro: aylık özet açıldı');
    ok((await p.textContent('#report')).includes('BİM için kart'), 'pro: market kart bilgisi');
    await p.click('#repClose'); await p.evaluate(() => go('settings')); await p.waitForTimeout(300);
    ok(await p.locator('#manageSub').count() === 1, 'pro: aboneliği yönet butonu');
    ok((await p.textContent('#credText')).includes('iptal edildi'), 'pro: iptal bilgisi');
    ok((await p.textContent('#planPill')).includes('Yıllık'), 'pro: paket etiketi');
    ok(errs.length === 0, 'pro: JS hatası yok ' + errs.join(' | ')); }
  // 3c) Derin link ?ara=
  { const { p, errs } = await page(b, WEB, '/?ara=domates', { loggedIn: true });
    await p.waitForTimeout(1800);
    ok(await p.evaluate(() => !document.querySelector('#v-prices').classList.contains('hidden')), 'deeplink: fiyatlar sekmesi');
    ok((await p.textContent('#pResults')).includes('ortak'), 'deeplink: sonuç gösterildi');
    ok(errs.length === 0, 'deeplink: JS hatası yok ' + errs.join(' | ')); }
  // 4) Admin
  { const { p, errs } = await page(b, WEB, '/admin.html', { loggedIn: true, admin: true }, { width: 1280, height: 900 });
    await p.waitForTimeout(600);
    ok(await p.isVisible('#app'), 'admin: panel açıldı');
    ok((await p.textContent('#kpis')).includes('$875'), 'admin: MRR');
    ok(await p.locator('#cScans div').count() === 14, 'admin: grafik');
    await p.click('button[data-t=users]'); await p.waitForTimeout(300);
    ok(await p.locator('#uRows tr').count() === 2, 'admin: kullanıcı listesi');
    ok(await p.locator('#uRows b').count() === 0, 'admin: XSS kaçışı');
    await p.click('[data-cred="0"]'); await p.fill('input[name=amount]', '10'); await p.click('#dlgOk'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => __calls.some(c => c[1] === 'admin_grant_credits' && c[2].p_amount === 10 && c[2].p_user === 'u2')), 'admin: kredi verme');
    await p.click('[data-plan="1"]'); await p.selectOption('select[name=plan]', 'pro_monthly'); await p.click('#dlgOk'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => __calls.some(c => c[1] === 'admin_set_plan' && c[2].p_plan === 'pro' && c[2].p_billing === 'monthly')), 'admin: paket değiştirme');
    await p.click('button[data-t=notify]'); await p.fill('#bTitle', 'Merhaba'); await p.fill('#bBody', 'Test');
    p.once('dialog', d => d.accept()); await p.click('#bSend'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => __calls.some(c => c[1] === 'admin_broadcast')), 'admin: toplu bildirim');
    await p.click('button[data-t=settings]'); await p.waitForTimeout(300);
    ok(await p.locator('#s_pro_monthly_credits').inputValue() === '100', 'admin: ayarlar yüklendi');
    await p.click('button[data-t=audit]'); await p.waitForTimeout(300);
    ok((await p.textContent('#aRows')).includes('grant_credits'), 'admin: işlem kayıtları');
    ok(errs.length === 0, 'admin: JS hatası yok ' + errs.join(' | '));
    await p.click('button[data-t=dash]'); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/admin.png' }); }
  { const { p } = await page(b, WEB, '/admin.html', { loggedIn: true, admin: false });
    ok((await p.textContent('#gateMsg')).includes('yetkin yok'), 'admin: yetkisiz kullanıcı engellenir'); }
  // 5) Reklam alanları + izinli bildirim sorusu
  { const { p, errs } = await page(b, WEB, '/', { loggedIn: true });
    await p.waitForTimeout(2200);
    ok(await p.locator('.adbox[data-slot=home_top]').count() === 1, 'reklam: panel üstünde gösterildi');
    ok((await p.textContent('.adbox[data-slot=home_top]')).includes('Reklam'), 'reklam: "Reklam" etiketi var');
    ok(await p.getAttribute('.adbox[data-slot=home_top]', 'rel') === 'noopener noreferrer sponsored', 'reklam: güvenli link');
    ok(await p.evaluate(() => __calls.some(c => c[1] === 'track_ad' && c[2].p_event === 'view')), 'reklam: görüntülenme sayıldı');
    await p.evaluate(() => go('prices')); await p.waitForTimeout(800);
    ok(await p.locator('.adbox.wide img').count() === 1, 'reklam: fiyatlar sayfasında büyük görsel');
    await p.evaluate(() => go('home')); await p.waitForTimeout(800);
    ok(await p.locator('.adbox[data-slot=home_top]').count() === 1, 'reklam: sekme değişince çoğalmıyor');
    ok(!(await p.isVisible('#askYes')), 'bildirim: kullanıcı fiş eklemeden sorulmaz');
    await p.evaluate(() => window.dispatchEvent(new Event('fis:scanned'))); await p.waitForTimeout(1900);
    ok(await p.isVisible('#askYes'), 'bildirim: ilk fişten sonra izin sorusu çıkar');
    ok((await p.textContent('#modalBody')).includes('2 günde 1'), 'bildirim: sıklık bilgisi yazıyor');
    await p.click('#askNo'); await p.evaluate(() => window.dispatchEvent(new Event('fis:scanned'))); await p.waitForTimeout(1900);
    ok(!(await p.isVisible('#askYes')), 'bildirim: "Şimdi değil" sonrası hemen tekrar sorulmaz');
    await p.evaluate(() => go('settings')); await p.waitForTimeout(300);
    ok(await p.locator('#pushPrefs [data-pref]').count() === 5, 'bildirim: 5 ayrı tercih');
    ok(errs.length === 0, 'reklam/bildirim: JS hatası yok ' + errs.join(' | ')); }
  { const { p } = await page(b, WEB, '/', { loggedIn: true, rpc: { active_ad: null } });
    await p.waitForTimeout(2000);
    ok(await p.locator('.adbox').count() === 0, 'reklam: Pro / reklam yoksa hiçbir şey gösterilmez'); }
  // 6) Admin reklam yönetimi
  { const { p, errs } = await page(b, WEB, '/admin.html', { loggedIn: true, admin: true }, { width: 1280, height: 900 });
    await p.waitForTimeout(500); await p.click('button[data-t=ads]'); await p.waitForTimeout(400);
    ok(await p.locator('#adRows tr').count() === 1, 'admin reklam: liste');
    ok((await p.textContent('#adRows')).includes('3.0%'), 'admin reklam: tıklama oranı');
    await p.click('#adNew'); await p.selectOption('select[name=slot]', 'prices'); await p.fill('input[name=title]', 'Yeni kampanya');
    await p.fill('input[name=link_url]', 'https://reklamveren.com');
    await p.setInputFiles('input[name=img]', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.alloc(2000) });
    await p.click('#dlgOk'); await p.waitForTimeout(500);
    const saved = await p.evaluate(() => __calls.find(c => c[1] === 'admin_ad_save'));
    ok(saved && saved[2].p.slot === 'prices' && saved[2].p.title === 'Yeni kampanya' && /\/public\/ads\//.test(saved[2].p.image_url), 'admin reklam: görselli kayıt');
    p.once('dialog', d => d.accept()); await p.click('[data-ad-del="0"]'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => __calls.some(c => c[1] === 'admin_ad_delete')), 'admin reklam: silme');
    ok(errs.length === 0, 'admin reklam: JS hatası yok ' + errs.join(' | '));
    await p.screenshot({ path: '/tmp/admin-ads.png' }); }
  await b.close(); console.log(fails ? `\n${fails} HATA` : '\nTÜM TESTLER GEÇTİ'); process.exit(fails ? 1 : 0);
})();
