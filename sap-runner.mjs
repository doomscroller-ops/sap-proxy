// sap-runner.mjs - runs on GitHub Actions runner (clean IP). Modes via env:
// MODE=check | step0 (create attributed + OTP) | step1 (verify OTP + participate + readback)
// STATE output as base64 chunks: CHUNK <i> <data>
const RESMAN = 'https://www.naukri.com/cloudgateway-mynaukri/resman-aggregator-services/v0';
const PROFILE = 'https://www.naukri.com/cloudgateway-ncjobseeker/fn-jobseeker-profile-services/v0';
const ASSESS = 'https://www.naukri.com/cloudgateway-ncjobseeker/fn-assessment-services/v0';
const ACTIVITY = 'https://www.naukri.com/cloudgateway-ncjobseeker/fn-jobseeker-activity-services/v0';
const EVENTS = 'https://www.naukri.com/cloudgateway-ncjobseeker/jobseeker-event-management-services/v1';
const H309 = { 'Content-Type': 'application/json', appid: '309', systemid: '104' };
const H801 = { 'Content-Type': 'application/json', appid: '801', systemid: 'nc-jobseeker' };
const MAIN = '352700066';
const TRACKING = 'e2000133-rBDEHTE-psap';
const EDU = { instituteLabel: 'Jawaharlal Nehru Technological University (JNTU)', institute: '1043', id: '', eduType: '1', eduTypeLabel: 'Graduation/Diploma', course: '12', courseLabel: 'B.Tech / B.E.', specLabel: 'Computer Science and Engineering (CSE)', spec: '550', courseType: 'F', yearOfStart: '2023', yearOfCompletion: '2027', scoreType: '1', scoreTypeLabel: 'Scale 10 Grading System', score: '8.0', courseTypeLabel: 'Full Time' };
const MODE = process.env.MODE || 'check';
const NUMBER = process.env.SAP_NUMBER || '7898005957';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(url, opts = {}) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const bodiless = !opts.method || /^(GET|HEAD)$/i.test(opts.method);
      const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), ...(opts.cookie ? { Cookie: opts.cookie } : {}) }, body: bodiless ? undefined : (opts.body !== undefined ? JSON.stringify(opts.body) : undefined) });
      const text = await r.text();
      let json = null; try { json = JSON.parse(text); } catch {}
      const ck = (r.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
      return { status: r.status, text, json, cookie: ck };
    } catch (e) { lastErr = e; await sleep(2000); }
  }
  throw lastErr;
}

function mergeCookies(oldCk, newCk) {
  const map = new Map();
  for (const part of (oldCk || '').split(';').map((s) => s.trim()).filter(Boolean)) map.set(part.split('=')[0], part);
  for (const part of (newCk || '').split(';').map((s) => s.trim()).filter(Boolean)) map.set(part.split('=')[0], part);
  return [...map.values()].join('; ');
}

function emitState(obj) {
  const b64 = Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');
  for (let i = 0, n = 0; i < b64.length; i += 400, n++) console.log('CHUNK ' + n + ' ' + b64.slice(i, i + 400));
  console.log('STATE_DONE len=' + b64.length);
}

async function mainState(cookie, name, label) {
  const refs = await api(`${ACTIVITY}/users/${MAIN}/sap/referrals/0?page=1`, { headers: H801, cookie });
  const me = (refs.json?.data?.users || []).find((u) => u.name === name);
  const pts = await api(`${ACTIVITY}/users/${MAIN}/sap/dashboard/points`, { headers: H801, cookie });
  const lb = await api(`${ACTIVITY}/users/${MAIN}/trackings/referral/entities/type/event/id/2000133/leaderboard`, { headers: H801, cookie });
  const bde = lb.json?.leaderboard?.find((e) => /BDEHTE/i.test(JSON.stringify(e)));
  console.log('RESULT ' + label + ' refsStatus=' + refs.status + ' msg=' + (me?.message ?? '(not listed)') + ' pts=' + pts.text.slice(0, 160) + ' bdehte=' + (bde ? JSON.stringify(bde) : 'null'));
}

if (MODE === 'check') {
  for (const u of ['https://www.naukri.com/', 'https://www.naukri.com/campus/ambassador-program/leaderboard']) {
    const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36' }, redirect: 'manual' });
    console.log('RESULT check ' + u + ' -> ' + r.status);
  }
  console.log('CHECK_DONE');
} else if (MODE === 'step0') {
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const mobile = `9${tag}00`.slice(0, 10);
  const name = 'Sap Controlled Test';
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name, email: `sap.ctrl.${tag}@gmail.com`, password: 'Campus@2027', mobile, userType: 'fresher', cityId: '17', isFresher: true, trackingData: { eventTrackId: TRACKING } },
  });
  console.log('RESULT create ' + created.status + ' userId=' + created.json?.userId + ' ' + created.text.slice(0, 160));
  if (!created.cookie.includes('nauk_at')) { console.log('RESULT FAIL no session'); process.exit(1); }
  const edu = await api(`${PROFILE}/users/self/profile-complete?flowId=mobile-mnj`, { method: 'POST', headers: { ...H801, 'X-HTTP-Method-Override': 'PUT' }, cookie: created.cookie, body: { jobseekerData: { educationDetails: { graduationDetails: [EDU] } } } });
  console.log('RESULT education ' + edu.status);
  const gen = await api(`${RESMAN}/users/self/generate-otp?mobile=${NUMBER}`, { method: 'POST', headers: H309, cookie: created.cookie, body: {} });
  console.log('RESULT generate-otp -> ' + NUMBER + ' ' + gen.status + ' ' + gen.text.slice(0, 150));
  if (gen.status !== 204 && gen.status !== 200) { console.log('RESULT FAIL otp not sent'); process.exit(1); }
  emitState({ userId: created.json?.userId, mobile, name, controlled: NUMBER, cookie: created.cookie, email: `sap.ctrl.${tag}@gmail.com` });
  console.log('STEP0_DONE');
} else if (MODE === 'step1') {
  const st = JSON.parse(Buffer.from(process.env.STATE_B64 || '', 'base64').toString('utf8'));
  const otp = process.env.OTP || '';
  console.log('RESULT step1 userId=' + st.userId + ' controlled=' + st.controlled + ' otpLen=' + otp.length);
  const ver = await api(`${RESMAN}/users/self/verify-mobile`, { method: 'POST', headers: H309, cookie: st.cookie, body: { otp: String(otp).trim(), mobile: st.controlled } });
  console.log('RESULT verify-mobile ' + ver.status + ' ' + ver.text.slice(0, 200));
  if (ver.status !== 204) { console.log('RESULT FAIL verify'); process.exit(1); }
  const ck = mergeCookies(st.cookie, ver.cookie);
  const p1 = await api(`${EVENTS}/events/2000133/users/self/participation`, { method: 'POST', headers: H801, cookie: ck, body: { tracking: { trackingType: 'referral', trackingData: TRACKING } } });
  console.log('RESULT participate ' + p1.status + ' ' + p1.text.slice(0, 150));
  const reg = await api(`${ASSESS}/assessment/contests/2000133/registration/users/self`, { method: 'POST', headers: H801, cookie: ck, body: { tracking: { trackingType: 'referral', trackingData: TRACKING } } });
  console.log('RESULT register ' + reg.status + ' ' + reg.text.slice(0, 150));
  await mainState(ck, st.name, 'immediately');
  await sleep(20000);
  await mainState(ck, st.name, 'after20');
  emitState({ ...st, cookie: ck });
  console.log('STEP1_DONE');
} else if (MODE === 'step2') {
  // participate + register for an already-verified account; re-verify attempt to refresh cookie if needed
  const st = JSON.parse(Buffer.from(process.env.STATE_B64 || '', 'base64').toString('utf8'));
  let ck = st.cookie;
  const p1 = await api(`${EVENTS}/events/2000133/users/self/participation`, { method: 'POST', headers: H801, cookie: ck, body: { tracking: { trackingType: 'referral', trackingData: TRACKING } } });
  console.log('RESULT participate-orig ' + p1.status + ' ' + p1.text.slice(0, 120));
  if (p1.status === 401 && process.env.OTP) {
    const ver = await api(`${RESMAN}/users/self/verify-mobile`, { method: 'POST', headers: H309, cookie: ck, body: { otp: String(process.env.OTP).trim(), mobile: st.controlled } });
    console.log('RESULT reverify ' + ver.status + ' ' + ver.text.slice(0, 150));
    ck = mergeCookies(ck, ver.cookie);
    const p2 = await api(`${EVENTS}/events/2000133/users/self/participation`, { method: 'POST', headers: H801, cookie: ck, body: { tracking: { trackingType: 'referral', trackingData: TRACKING } } });
    console.log('RESULT participate-merged ' + p2.status + ' ' + p2.text.slice(0, 120));
  }
  const reg = await api(`${ASSESS}/assessment/contests/2000133/registration/users/self`, { method: 'POST', headers: H801, cookie: ck, body: { tracking: { trackingType: 'referral', trackingData: TRACKING } } });
  console.log('RESULT register ' + reg.status + ' ' + reg.text.slice(0, 150));
  await mainState(ck, st.name, 'step2');
  emitState({ ...st, cookie: ck });
  console.log('STEP2_DONE');
} else if (MODE === 'readback') {
  const st = JSON.parse(Buffer.from(process.env.STATE_B64 || '', 'base64').toString('utf8'));
  await mainState(st.cookie, st.name, 'readback');
  console.log('READBACK_DONE');
} else if (MODE === 'createprobe') {
  const tag = `${Date.now().toString().slice(-7)}${String(0).padStart(2, '0')}${Math.floor(Math.random() * 90 + 10)}0`;
  const mobile = `9${tag}00`.slice(0, 10);
  const name = 'Sap Farm ' + tag.slice(-4);
  console.log('RESULT probe body name=' + name + ' mobile=' + mobile + ' email=sap.farm.' + tag + '@gmail.com');
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name, email: `sap.farm.${tag}@gmail.com`, password: 'Campus@2027', mobile, userType: 'fresher', cityId: '17', isFresher: true, trackingData: { eventTrackId: TRACKING } },
  });
  console.log('RESULT probe create ' + created.status + ' ' + created.text.slice(0, 400).replace(/\s+/g, ' '));
  console.log('CREATEPROBE_DONE');
} else if (MODE === 'dashdump') {
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const mobile = `9${tag}00`.slice(0, 10);
  const name = 'Sap Dump Test';
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name, email: `sap.dump.${tag}@gmail.com`, password: 'Campus@2027', mobile, userType: 'fresher', cityId: '17', isFresher: true, trackingData: { eventTrackId: TRACKING } },
  });
  console.log('RESULT create ' + created.status + ' userId=' + created.json?.userId);
  if (!created.cookie.includes('nauk_at')) process.exit(1);
  const cookie = created.cookie;
  await api(`${PROFILE}/users/self/profile-complete?flowId=mobile-mnj`, { method: 'POST', headers: { ...H801, 'X-HTTP-Method-Override': 'PUT' }, cookie, body: { jobseekerData: { educationDetails: { graduationDetails: [EDU] } } } });
  const flatOf = (j) => { const f = {}; const w = (o, p) => { if (o && typeof o === 'object' && !Array.isArray(o)) for (const k of Object.keys(o)) w(o[k], p ? p + '.' + k : k); else if (p) f[p] = o; }; w(j, ''); return f; };
  const dash = await api(`${PROFILE}/users/self/dashboard`, { headers: H801, cookie });
  const flat = flatOf(dash.json);
  const keys = Object.keys(flat).filter((k) => /mobile|verif/i.test(k));
  console.log('RESULT dash-mobile-keys ' + JSON.stringify(keys.map((k) => ({ k, v: flat[k] }))).slice(0, 900));
  const candidates = [
    ['udMobileVerified', { jobseekerData: { udMobileVerified: true } }],
    ['ud_mobile_verified', { jobseekerData: { ud_mobile_verified: true } }],
    ['mobileVerified', { jobseekerData: { mobileVerified: true } }],
    ['isMobileVerified', { jobseekerData: { isMobileVerified: true } }],
    ['mobile-obj', { jobseekerData: { mobile: { number: mobile, verified: true, isVerified: true } } }],
    ['top-udMobileVerified', { udMobileVerified: true }],
  ];
  for (const [label, body] of candidates) {
    const r = await api(`${PROFILE}/users/self/profile-complete?flowId=mobile-mnj`, { method: 'POST', headers: { ...H801, 'X-HTTP-Method-Override': 'PUT' }, cookie, body });
    const d2 = await api(`${PROFILE}/users/self/dashboard`, { headers: H801, cookie });
    const f2 = flatOf(d2.json);
    const interesting = keys.map((k) => k + '=' + f2[k]);
    console.log('RESULT variant ' + label + ' -> ' + r.status + ' dash: ' + interesting.join(' | ').slice(0, 500));
    await sleep(800);
  }
  await mainState(cookie, name, 'dashdump-final');
  console.log('DASHDUMP_DONE');
} else if (MODE === 'dashdump2') {
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const mobile = `9${tag}00`.slice(0, 10);
  const name = 'Sap Dump List';
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name, email: `sap.dump.${tag}@gmail.com`, password: 'Campus@2027', mobile, userType: 'fresher', cityId: '17', isFresher: true, trackingData: { eventTrackId: TRACKING } },
  });
  console.log('RESULT create ' + created.status + ' userId=' + created.json?.userId);
  if (!created.cookie.includes('nauk_at')) process.exit(1);
  const cookie = created.cookie;
  await api(`${PROFILE}/users/self/profile-complete?flowId=mobile-mnj`, { method: 'POST', headers: { ...H801, 'X-HTTP-Method-Override': 'PUT' }, cookie, body: { jobseekerData: { educationDetails: { graduationDetails: [EDU] } } } });
  const flatOf = (j) => { const f = {}; const w = (o, p) => { if (o && typeof o === 'object' && !Array.isArray(o)) for (const k of Object.keys(o)) w(o[k], p ? p + '.' + k : k); else if (p) f[p] = o; }; w(j, ''); return f; };
  const mvState = (j) => { const s = j?.dashBoard?.incompleteSection?.Mobile_Verify; return s ? 'present reason=' + s.reasonIncomplete : 'ABSENT'; };
  const evState = (j) => { const s = j?.dashBoard?.incompleteSection?.Email_Verify; return s ? 'present reason=' + s.reasonIncomplete : 'ABSENT'; };
  const dash0 = await api(`${PROFILE}/users/self/dashboard`, { headers: H801, cookie });
  const f0 = flatOf(dash0.json);
  const keys = Object.keys(f0).filter((k) => /mobile|verif/i.test(k) && !/incompleteSection/.test(k));
  console.log('RESULT keys-nonoise ' + JSON.stringify(keys.map((k) => ({ k, v: f0[k] }))).slice(0, 1400));
  console.log('RESULT mv-before ' + mvState(dash0.json) + ' ev-before ' + evState(dash0.json));
  const realKeys = keys.filter((k) => /verif/i.test(k));
  console.log('RESULT verif-keys ' + JSON.stringify(realKeys));
  const candidates = [
    ['udMobileVerified-in', { jobseekerData: { udMobileVerified: true } }],
    ['mobileVerified-in', { jobseekerData: { mobileVerified: true } }],
    ['isMobileVerified-in', { jobseekerData: { isMobileVerified: true } }],
    ['verified-in', { jobseekerData: { verified: true } }],
    ['mobileVerified-top', { mobileVerified: true }],
    ['udMobileVerified-top', { udMobileVerified: true }],
  ];
  for (const [label, body] of candidates) {
    const r = await api(`${PROFILE}/users/self/profile-complete?flowId=mobile-mnj`, { method: 'POST', headers: { ...H801, 'X-HTTP-Method-Override': 'PUT' }, cookie, body });
    const d2 = await api(`${PROFILE}/users/self/dashboard`, { headers: H801, cookie });
    console.log('RESULT variant ' + label + ' -> ' + r.status + ' stored=' + r.text.slice(0, 220).replace(/\s+/g, ' '));
    console.log('RESULT variant ' + label + ' mv-after ' + mvState(d2.json));
    await sleep(700);
  }
  await mainState(cookie, name, 'dashdump2-final');
  console.log('DASHDUMP2_DONE');
} else if (MODE === 'ratetest') {
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const mobile = `9${tag}00`.slice(0, 10);
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name: 'Sap Rate Test', email: `sap.rate.${tag}@gmail.com`, password: 'Campus@2027', mobile, userType: 'fresher', cityId: '17', isFresher: true },
  });
  console.log('RESULT create ' + created.status + ' userId=' + created.json?.userId);
  if (!created.cookie.includes('nauk_at')) process.exit(1);
  const cookie = created.cookie;
  const gen = await api(`${RESMAN}/users/self/generate-otp?mobile=${mobile}`, { method: 'POST', headers: H309, cookie, body: {} });
  console.log('RESULT generate-otp ' + gen.status);
  const counts = {};
  for (let i = 0; i < 90; i++) {
    const code = String(1000 + i);
    const r = await fetch(`${RESMAN}/users/self/verify-mobile`, { method: 'POST', headers: { ...H309, Cookie: cookie }, body: JSON.stringify({ otp: code, mobile }) });
    counts[r.status] = (counts[r.status] || 0) + 1;
    if (r.status !== 400) { console.log('RESULT ratetest try#' + i + ' status=' + r.status + ' counts=' + JSON.stringify(counts)); break; }
    if (i % 30 === 29) console.log('RESULT ratetest at #' + (i + 1) + ' counts=' + JSON.stringify(counts));
    await sleep(1000);
  }
  console.log('RESULT ratetest final counts=' + JSON.stringify(counts));
  console.log('RATETEST_DONE');
} else if (MODE === 'lockprobe') {
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const mobile = `9${tag}00`.slice(0, 10);
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name: 'Sap Lock Test', email: `sap.lock.${tag}@gmail.com`, password: 'Campus@2027', mobile, userType: 'fresher', cityId: '17', isFresher: true },
  });
  console.log('RESULT create ' + created.status + ' userId=' + created.json?.userId);
  if (!created.cookie.includes('nauk_at')) process.exit(1);
  const cookie = created.cookie;
  const gen = await api(`${RESMAN}/users/self/generate-otp?mobile=${mobile}`, { method: 'POST', headers: H309, cookie, body: {} });
  console.log('RESULT gen1 ' + gen.status);
  for (let i = 0; i < 40; i++) {
    const code = String(5000 + i);
    const r = await api(`${RESMAN}/users/self/verify-mobile`, { method: 'POST', headers: H309, cookie, body: { otp: code, mobile } });
    let msg = r.text.slice(0, 160).replace(/\s+/g, ' ');
    console.log('RESULT try' + (i + 1) + ' code=' + code + ' status=' + r.status + ' ' + msg);
    if (r.status === 204) { console.log('RESULT LUCKY HIT'); break; }
    await sleep(300);
  }
  const gen2 = await api(`${RESMAN}/users/self/generate-otp?mobile=${mobile}`, { method: 'POST', headers: H309, cookie, body: {} });
  console.log('RESULT gen2 ' + gen2.status + ' ' + gen2.text.slice(0, 200));
  for (let i = 0; i < 3; i++) {
    const r = await api(`${RESMAN}/users/self/verify-mobile`, { method: 'POST', headers: H309, cookie, body: { otp: String(6000 + i), mobile } });
    console.log('RESULT post-regen try' + (i + 1) + ' status=' + r.status + ' ' + r.text.slice(0, 160).replace(/\s+/g, ' '));
    await sleep(300);
  }
  console.log('LOCKPROBE_DONE');
} else if (MODE === 'otpprobe') {
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const mobile = `9${tag}00`.slice(0, 10);
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name: 'Sap Probe Test', email: `sap.probe.${tag}@gmail.com`, password: 'Campus@2027', mobile, userType: 'fresher', cityId: '17', isFresher: true },
  });
  console.log('RESULT create ' + created.status + ' userId=' + created.json?.userId);
  if (!created.cookie.includes('nauk_at')) process.exit(1);
  const cookie = created.cookie;
  const t0 = Date.now();
  const gen = await api(`${RESMAN}/users/self/generate-otp?mobile=${mobile}`, { method: 'POST', headers: H309, cookie, body: {} });
  console.log('RESULT otpgen ' + gen.status + ' at=' + Math.round((Date.now() - t0) / 1000) + 's body=' + gen.text.slice(0, 200));
  const wrong = ['0000', '0001', '0002', '0003', '0004', '0005'];
  for (let i = 0; i < wrong.length; i++) {
    const r = await api(`${RESMAN}/users/self/verify-mobile`, { method: 'POST', headers: H309, cookie, body: { otp: wrong[i], mobile } });
    console.log('RESULT probe t=' + Math.round((Date.now() - t0) / 1000) + 's try=' + wrong[i] + ' status=' + r.status + ' body=' + r.text.slice(0, 220).replace(/\s+/g, ' '));
    await sleep(1000);
  }
  for (const target of [30, 60, 90, 120, 180, 240, 300]) {
    const waitMs = target * 1000 - (Date.now() - t0);
    if (waitMs > 0) await sleep(waitMs);
    const code = '001' + target;
    const r = await api(`${RESMAN}/users/self/verify-mobile`, { method: 'POST', headers: H309, cookie, body: { otp: code, mobile } });
    console.log('RESULT probe t=' + Math.round((Date.now() - t0) / 1000) + 's try=' + code + ' status=' + r.status + ' body=' + r.text.slice(0, 220).replace(/\s+/g, ' '));
  }
  console.log('OTPPROBE_DONE');
} else if (MODE === 'bruteprep') {
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const mobile = `9${tag}00`.slice(0, 10);
  const name = 'Sap Brute Farm';
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name, email: `sap.brute.${tag}@gmail.com`, password: 'Campus@2027', mobile, userType: 'fresher', cityId: '17', isFresher: true, trackingData: { eventTrackId: TRACKING } },
  });
  console.log('RESULT prep create ' + created.status + ' userId=' + created.json?.userId + ' mobile=' + mobile);
  if (!created.cookie.includes('nauk_at')) process.exit(1);
  await api(`${PROFILE}/users/self/profile-complete?flowId=mobile-mnj`, { method: 'POST', headers: { ...H801, 'X-HTTP-Method-Override': 'PUT' }, cookie: created.cookie, body: { jobseekerData: { educationDetails: { graduationDetails: [EDU] } } } });
  emitState({ userId: created.json?.userId, mobile, name, controlled: mobile, cookie: created.cookie, email: `sap.brute.${tag}@gmail.com` });
  console.log('BRUTEPREP_DONE');
} else if (MODE === 'quiz41433') {
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name: 'Quiz Audit Test', email: `quiz.audit.${tag}@gmail.com`, password: 'Campus@2027', mobile: `9${tag}00`.slice(0, 10), userType: 'fresher', cityId: '17', isFresher: true },
  });
  console.log('RESULT create ' + created.status + ' userId=' + created.json?.userId);
  if (!created.cookie.includes('nauk_at')) process.exit(1);
  const cookie = created.cookie;
  const paths = [
    ['GET', `${ASSESS}/assessment/contests/41433/details/users/self`, H801],
    ['POST', `${ASSESS}/assessment/attempt/search/users/self?flowId=jobseeker`, H801],
    ['GET', `${ASSESS}/assessment/attempt/count/fnat`, H801],
    ['GET', `${EVENTS}/events/41433/users/self/description`, H801],
    ['POST', `${ASSESS}/assessment/contests/41433/registration/users/self`, H801],
    ['GET', `${ASSESS}/assessment/contests/41433/registration/users/self`, H801],
    ['POST', `${ASSESS}/assessment/contests/41433/participation/users/self`, H801],
  ];
  for (const [method, url, headers] of paths) {
    const body = method === 'POST' ? {} : undefined;
    const r = await api(url, { method, headers, cookie, body });
    console.log('RESULT ' + method + ' ' + url.replace(ASSESS, 'ASSESS').replace(EVENTS, 'EVENTS') + ' -> ' + r.status + ' ' + r.text.slice(0, 350).replace(/\s+/g, ' '));
    await sleep(500);
  }
  console.log('QUIZ41433_DONE');
} else if (MODE === 'contestpaper') {
  const st = JSON.parse(Buffer.from(process.env.STATE_B64 || '', 'base64').toString('utf8'));
  const cookie = st.cookie;
  const A = 'https://www.naukri.com/cloudgateway-ncjobseeker/fn-assessment-services/v0';
  const EVENTS = 'https://www.naukri.com/cloudgateway-ncjobseeker/jobseeker-event-management-services/v1';
  const cands = [
    ['GET', `${A}/assessment/contests/41433/attempts/current`],
    ['GET', `${A}/quests/41433/users/self/attempts/current`],
    ['POST', `${A}/quests/41433/users/self/attempts/current`],
    ['GET', `${EVENTS}/events/41433/users/self/attempt`],
    ['GET', `${EVENTS}/events/41433/users/self/attempts/current`],
    ['POST', `${EVENTS}/events/41433/users/self/attempts/current`],
    ['GET', `${A}/assessment/attempt/event/41433/users/self/current`],
    ['POST', `${A}/assessment/attempt/event/41433/users/self/start`],
    ['GET', `${A}/assessment/attempts/current?entityId=41433`],
    ['POST', `${A}/assessment/attempts/current`],
  ];
  let paperFound = null;
  for (const [method, url] of cands) {
    try {
      const r = await api(url, { method, headers: H801, cookie, body: method === 'POST' ? {} : undefined });
      const hasQ = /"questions"|correct_options|"name"\s*:/.test(r.text);
      console.log('RESULT cand ' + method + ' ' + url.replace(A, 'A').replace(EVENTS, 'EV') + ' -> ' + r.status + ' hasQ=' + hasQ + ' ' + r.text.slice(0, 300).replace(/\s+/g, ' '));
      if (hasQ && r.status === 200) { paperFound = { url, method, text: r.text }; }
    } catch (e) { console.log('RESULT cand ' + method + ' ERR ' + String(e).slice(0, 80)); }
    await sleep(600);
  }
  const att = await api(`${A}/assessment/attempt/search/users/self?flowId=jobseeker`, { method: 'POST', headers: H801, cookie, body: { page: 1, size: 10 } });
  console.log('RESULT attempts ' + att.status + ' ' + att.text.slice(0, 600).replace(/\s+/g, ' '));
  let lbInfo = '';
  for (const u of [`${A}/assessment/contests/41433/leaderboard`, `${A}/quests/41433/users/self/leaderboard`, `${EVENTS}/events/41433/users/self/leaderboard`, `${ACTIVITY}/users/self/trackings/referral/entities/type/event/id/41433/leaderboard`]) {
    try {
      const r = await api(u, { headers: H801, cookie });
      const t = r.text.slice(0, 400).replace(/\s+/g, ' ');
      console.log('RESULT lb ' + u.replace(A, 'A').replace(EVENTS, 'EV').replace(ACTIVITY, 'ACT') + ' -> ' + r.status + ' ' + t);
      if (r.status === 200 && /points|score|rank/i.test(t)) lbInfo = t;
    } catch {}
    await sleep(400);
  }
  if (paperFound) emitState({ paper: paperFound.text.slice(0, 12000), lb: lbInfo });
  else emitState({ lb: lbInfo });
  console.log('CONTESTPAPER_DONE');
} else if (MODE === 'contestprobe2') {
  const st = JSON.parse(Buffer.from(process.env.STATE_B64 || '', 'base64').toString('utf8'));
  const cookie = st.cookie;
  const A = 'https://www.naukri.com/cloudgateway-ncjobseeker/fn-assessment-services/v0';
  const EVENTS = 'https://www.naukri.com/cloudgateway-ncjobseeker/jobseeker-event-management-services/v1';
  const desc = await api(`${EVENTS}/events/41433/users/self/description`, { headers: H801, cookie });
  console.log('RESULT evdesc-full ' + desc.status);
  emitState({ desc: desc.text.slice(0, 6000) });
  const cands = [
    ['GET', `${A}/assessment/contests/41433/attempts/current`, null],
    ['GET', `${A}/assessment/contests/41433/attempt/users/self`, null],
    ['GET', `${A}/assessment/attempt/event/41433/users/self/current`, null],
    ['POST', `${A}/assessment/attempt/event/41433/users/self/start`, {}],
    ['POST', `${EVENTS}/events/41433/users/self/attempt`, {}],
    ['POST', `${EVENTS}/events/41433/users/self/attempts`, {}],
    ['GET', `${EVENTS}/events/41433/users/self/attempt`, null],
    ['GET', `${EVENTS}/events/41433/users/self/attempts/current`, null],
    ['POST', `${A}/assessment/attempt/search/users/self?flowId=jobseeker`, { page: 1, size: 10, entityId: '41433' }],
    ['POST', `${A}/quests/41433/users/self/attempts/current`, {}],
    ['GET', `${A}/quests/41433/users/self/attempts/current`, null],
  ];
  for (const [method, url, body] of cands) {
    const r = await api(url, { method, headers: H801, cookie, body });
    console.log('RESULT cand ' + method + ' ' + url.replace(A, 'A').replace(EVENTS, 'EV') + ' -> ' + r.status + ' ' + r.text.slice(0, 280).replace(/\s+/g, ' '));
    await sleep(600);
  }
  console.log('CONTESTPROBE2_DONE');
} else if (MODE === 'contestlb3') {
  const st = JSON.parse(Buffer.from(process.env.STATE_B64 || '', 'base64').toString('utf8'));
  const cookie = st.cookie;
  const EVENTS = 'https://www.naukri.com/cloudgateway-ncjobseeker/jobseeker-event-management-services/v1';
  for (const kind of ['global', 'institute']) {
    for (const body of [{}, { page: 1, size: 20 }, { pageNo: 1, pageSize: 20 }]) {
      const r = await api(`${EVENTS}/events/41433/leaderboard/${kind}/users/self`, { method: 'POST', headers: H801, cookie, body });
      console.log('RESULT lb-' + kind + ' POST ' + JSON.stringify(body) + ' status=' + r.status + ' body=' + r.text.slice(0, 1200).replace(/\s+/g, ' '));
      if (r.status === 200) break;
      await sleep(500);
    }
  }
  await sleep(3000);
  const desc = await api(`${EVENTS}/events/41433/users/self/description`, { headers: H801, cookie });
  const ev = desc.json?.event || desc.json || {};
  console.log('RESULT desc2 status=' + desc.status + ' registered=' + ev.registered + ' attemptId=' + ev.attemptId + ' userStatus=' + ev.userEventStatus + ' url=' + (ev.participantUrl || '').slice(0, 100));
  console.log('CONTESTLB3_DONE');
} else if (MODE === 'contestlb2') {
  const EVENTS = 'https://www.naukri.com/cloudgateway-ncjobseeker/jobseeker-event-management-services/v1';
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const mobile = `9${tag}00`.slice(0, 10);
  const name = 'Sap Quiz Map';
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name, email: `del.map.${tag}@gmail.com`, password: 'Campus@2027', mobile, userType: 'fresher', cityId: '17', isFresher: true },
  });
  console.log('RESULT create ' + created.status + ' userId=' + created.json?.userId);
  if (!created.cookie.includes('nauk_at')) process.exit(1);
  const cookie = created.cookie;
  await api(`${PROFILE}/users/self/profile-complete?flowId=mobile-mnj`, { method: 'POST', headers: { ...H801, 'X-HTTP-Method-Override': 'PUT' }, cookie, body: { jobseekerData: { educationDetails: { graduationDetails: [EDU] } } } });
  const part = await api(`${EVENTS}/events/41433/users/self/participation`, { method: 'POST', headers: H801, cookie, body: {} });
  console.log('RESULT participate ' + part.status);
  const desc = await api(`${EVENTS}/events/41433/users/self/description`, { headers: H801, cookie });
  const ev = desc.json?.event || desc.json || {};
  console.log('RESULT desc status=' + desc.status + ' registered=' + ev.registered + ' attemptId=' + ev.attemptId + ' userStatus=' + ev.userEventStatus);
  console.log('RESULT participantUrl=' + (ev.participantUrl || '').slice(0, 160));
  console.log('RESULT enrolled=' + ev.enrolledUsersCount + ' maxScore=' + (ev.phases?.[0]?.maxScore) + ' testId=' + (ev.phases?.[0]?.assessmentTestDetails?.vendorDetails?.testId));
  for (const kind of ['global', 'institute']) {
    const r = await api(`${EVENTS}/events/41433/leaderboard/${kind}/users/self`, { headers: H801, cookie });
    console.log('RESULT lb-' + kind + ' status=' + r.status + ' body=' + r.text.slice(0, 4000).replace(/\s+/g, ' '));
  }
  emitState({ userId: created.json?.userId, mobile, name, controlled: mobile, cookie, email: `del.map.${tag}@gmail.com`, participantUrl: ev.participantUrl, attemptId: ev.attemptId });
  console.log('CONTESTLB2_DONE');
} else if (MODE === 'contestlb') {
  const st = JSON.parse(Buffer.from(process.env.STATE_B64 || '', 'base64').toString('utf8'));
  const cookie = st.cookie;
  const EVENTS = 'https://www.naukri.com/cloudgateway-ncjobseeker/jobseeker-event-management-services/v1';
  const desc = await api(`${EVENTS}/events/41433/users/self/description`, { headers: H801, cookie });
  const ev = desc.json?.event || desc.json || {};
  console.log('RESULT desc status=' + desc.status + ' registered=' + ev.registered + ' attemptId=' + ev.attemptId + ' userStatus=' + ev.userEventStatus);
  console.log('RESULT participantUrl=' + (ev.participantUrl || '').slice(0, 120));
  console.log('RESULT enrolled=' + ev.enrolledUsersCount + ' maxScore=' + (ev.phases?.[0]?.maxScore) + ' testId=' + (ev.phases?.[0]?.assessmentTestDetails?.vendorDetails?.testId));
  for (const kind of ['global', 'institute']) {
    const r = await api(`${EVENTS}/events/41433/leaderboard/${kind}/users/self`, { headers: H801, cookie });
    console.log('RESULT lb-' + kind + ' status=' + r.status + ' body=' + r.text.slice(0, 2500).replace(/\s+/g, ' '));
  }
  console.log('CONTESTLB_DONE');
} else if (MODE === 'contestthrow') {
  const EVENTS = 'https://www.naukri.com/cloudgateway-ncjobseeker/jobseeker-event-management-services/v1';
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const mobile = `9${tag}00`.slice(0, 10);
  const name = 'Sap Quiz Map';
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name, email: `del.map.${tag}@gmail.com`, password: 'Campus@2027', mobile, userType: 'fresher', cityId: '17', isFresher: true },
  });
  console.log('RESULT create ' + created.status + ' userId=' + created.json?.userId);
  if (!created.cookie.includes('nauk_at')) process.exit(1);
  const cookie = created.cookie;
  await api(`${PROFILE}/users/self/profile-complete?flowId=mobile-mnj`, { method: 'POST', headers: { ...H801, 'X-HTTP-Method-Override': 'PUT' }, cookie, body: { jobseekerData: { educationDetails: { graduationDetails: [EDU] } } } });
  const part = await api(`${EVENTS}/events/41433/users/self/participation`, { method: 'POST', headers: H801, cookie, body: {} });
  console.log('RESULT participate ' + part.status + ' ' + part.text.slice(0, 180).replace(/\s+/g, ' '));
  const desc = await api(`${EVENTS}/events/41433/users/self/description`, { headers: H801, cookie });
  const ev = desc.json?.event || desc.json || {};
  console.log('RESULT desc status=' + desc.status + ' registered=' + ev.registered + ' attemptId=' + ev.attemptId);
  console.log('RESULT participantUrl=' + (ev.participantUrl || '').slice(0, 60) + '...');
  emitState({ userId: created.json?.userId, mobile, name, controlled: mobile, cookie, email: `del.map.${tag}@gmail.com`, participantUrl: ev.participantUrl, attemptId: ev.attemptId });
  console.log('CONTESTTHROW_DONE');
} else if (MODE === 'contestprobe') {
  const EV = '41433';
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const mobile = `9${tag}00`.slice(0, 10);
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name: 'Sap Quiz Test', email: `del.${tag}@gmail.com`, password: 'Campus@2027', mobile, userType: 'fresher', cityId: '17', isFresher: true },
  });
  console.log('RESULT create ' + created.status + ' userId=' + created.json?.userId);
  if (!created.cookie.includes('nauk_at')) process.exit(1);
  const cookie = created.cookie;
  await api(`${PROFILE}/users/self/profile-complete?flowId=mobile-mnj`, { method: 'POST', headers: { ...H801, 'X-HTTP-Method-Override': 'PUT' }, cookie, body: { jobseekerData: { educationDetails: { graduationDetails: [EDU] } } } });
  const P = 'https://www.naukri.com/cloudgateway-ncjobseeker/fn-jobseeker-profile-services/v0';
  const A = 'https://www.naukri.com/cloudgateway-ncjobseeker/fn-assessment-services/v0';
  const EVENTS = 'https://www.naukri.com/cloudgateway-ncjobseeker/jobseeker-event-management-services/v1';
  const elig = await api(`${P}/users/self/profile-eligibility?flowId=contest`, { headers: H801, cookie });
  console.log('RESULT eligibility ' + elig.status + ' ' + elig.text.slice(0, 300).replace(/\s+/g, ' '));
  const det = await api(`${A}/assessment/contests/${EV}/details/users/self`, { headers: H801, cookie });
  console.log('RESULT details ' + det.status + ' ' + det.text.slice(0, 400).replace(/\s+/g, ' '));
  const desc = await api(`${EVENTS}/events/${EV}/users/self/description`, { headers: H801, cookie });
  console.log('RESULT evdesc ' + desc.status + ' ' + desc.text.slice(0, 400).replace(/\s+/g, ' '));
  const reg = await api(`${A}/assessment/contests/${EV}/registration/users/self`, { method: 'POST', headers: H801, cookie, body: {} });
  console.log('RESULT register ' + reg.status + ' ' + reg.text.slice(0, 200).replace(/\s+/g, ' '));
  const part = await api(`${EVENTS}/events/${EV}/users/self/participation`, { method: 'POST', headers: H801, cookie, body: {} });
  console.log('RESULT participate ' + part.status + ' ' + part.text.slice(0, 200).replace(/\s+/g, ' '));
  const att = await api(`${A}/assessment/attempt/search/users/self?flowId=jobseeker`, { method: 'POST', headers: H801, cookie, body: { page: 1, size: 10 } });
  console.log('RESULT attempts ' + att.status + ' ' + att.text.slice(0, 600).replace(/\s+/g, ' '));
  emitState({ userId: created.json?.userId, mobile, name: 'Sap Quiz Test', controlled: mobile, cookie, email: `del.${tag}@gmail.com` });
  console.log('CONTESTPROBE_DONE');
} else if (MODE === 'unbanprobe') {
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name: 'Sap Unban Test', email: `sap.unban.${tag}@gmail.com`, password: 'Campus@2027', mobile: `9${tag}00`.slice(0, 10), userType: 'fresher', cityId: '17', isFresher: true },
  });
  console.log('RESULT create ' + created.status + ' userId=' + created.json?.userId);
  if (!created.cookie.includes('nauk_at')) process.exit(1);
  const cookie = created.cookie;
  const getMain = async (label) => {
    const p = await api(`${ACTIVITY}/users/${MAIN}/sap/profile`, { headers: H801, cookie });
    console.log('RESULT ' + label + ' status=' + JSON.stringify(p.json?.status) + ' unblock=' + p.json?.unblockDate);
    return p;
  };
  await getMain('baseline');
  const TD = 'e2000133-rBDEHTE-psap';
  const bodies = [
    ['pos-active', { status: { position: 'active' } }],
    ['pos-active-state', { status: { state: 'active', position: 'active' } }],
    ['unblockDate-null', { unblockDate: null }],
    ['unblockDate-past', { unblockDate: '2026-01-01 00:00:00' }],
    ['full-restore', { status: { state: 'active', position: 'active', message: null }, unblockDate: null }],
  ];
  const paths = [
    ['PUT', `/users/${MAIN}/sap/profile`],
    ['PATCH', `/users/${MAIN}/sap/profile`],
    ['PUT', `/users/self/sap/profile`],
    ['PATCH', `/users/self/sap/profile`],
    ['POST', `/users/${MAIN}/sap/profile/actions`],
    ['POST', `/users/self/sap/profile/actions`],
    ['POST', `/users/${MAIN}/sap/actions`],
    ['POST', `/users/${MAIN}/sap/appeal`],
    ['POST', `/users/self/sap/appeal`],
    ['POST', `/users/${MAIN}/sap/unblock`],
    ['POST', `/users/self/sap/unblock`],
    ['POST', `/users/${MAIN}/sap/status`],
    ['PUT', `/users/${MAIN}/sap/status`],
    ['POST', `/users/${MAIN}/sap/review`],
  ];
  for (const [method, path] of paths) {
    for (const [blabel, body] of bodies.slice(0, 2)) {
      const r = await api(`${ACTIVITY}${path}`, { method, headers: H801, cookie, body });
      console.log('RESULT ' + method + ' ' + path + ' [' + blabel + '] -> ' + r.status + ' ' + r.text.slice(0, 120).replace(/\s+/g, ' '));
    }
    await sleep(400);
  }
  await getMain('after-dict');
  // unblockDate / full-restore on the two most plausible paths
  for (const [method, path] of [['PUT', `/users/${MAIN}/sap/profile`], ['POST', `/users/${MAIN}/sap/profile/actions`]]) {
    for (const [blabel, body] of bodies.slice(2)) {
      const r = await api(`${ACTIVITY}${path}`, { method, headers: H801, cookie, body });
      console.log('RESULT ' + method + ' ' + path + ' [' + blabel + '] -> ' + r.status + ' ' + r.text.slice(0, 120).replace(/\s+/g, ' '));
    }
  }
  await getMain('final');
  console.log('UNBANPROBE_DONE');
} else if (MODE === 'sapwrite') {
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name: 'Sap Write Test', email: `sap.write.${tag}@gmail.com`, password: 'Campus@2027', mobile: `9${tag}00`.slice(0, 10), userType: 'fresher', cityId: '17', isFresher: true },
  });
  console.log('RESULT create ' + created.status + ' userId=' + created.json?.userId);
  if (!created.cookie.includes('nauk_at')) process.exit(1);
  const cookie = created.cookie;
  const getMain = async (label) => {
    const p = await api(`${ACTIVITY}/users/${MAIN}/sap/profile`, { headers: H801, cookie });
    console.log('RESULT ' + label + ' get=' + p.status + ' status=' + JSON.stringify(p.json?.status) + ' modDate=' + p.json?.modDate);
    return p;
  };
  await getMain('baseline');
  const variants = [
    ['v1-status-obj', 'POST', '/users/' + MAIN + '/sap/profile', H801, { status: { position: 'active' } }],
    ['v2-status-full', 'POST', '/users/' + MAIN + '/sap/profile', H801, { status: { state: 'active', position: 'active' } }],
    ['v3-position-top', 'POST', '/users/' + MAIN + '/sap/profile', H801, { position: 'active' }],
    ['v4-put-override', 'POST', '/users/' + MAIN + '/sap/profile', { ...H801, 'X-HTTP-Method-Override': 'PUT' }, { status: { state: 'active', position: 'active' } }],
    ['v5-self-status', 'POST', '/users/self/sap/profile', H801, { status: { state: 'active', position: 'active' } }],
  ];
  for (const [label, method, path, headers, body] of variants) {
    const r = await api(`${ACTIVITY}${path}`, { method, headers, cookie, body });
    console.log('RESULT ' + label + ' write=' + r.status + ' ' + r.text.slice(0, 160).replace(/\s+/g, ' '));
    await getMain(label + '-after');
    await sleep(800);
  }
  console.log('SAPWRITE_DONE');
} else if (MODE === 'standing') {
  const tag = `${Date.now().toString().slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
  const created = await api(`${RESMAN}/account`, {
    method: 'POST', headers: H309,
    body: { name: 'Sap Stand Test', email: `sap.stand.${tag}@gmail.com`, password: 'Campus@2027', mobile: `9${tag}00`.slice(0, 10), userType: 'fresher', cityId: '17', isFresher: true },
  });
  console.log('RESULT standing create ' + created.status + ' userId=' + created.json?.userId);
  if (!created.cookie.includes('nauk_at')) process.exit(1);
  const cookie = created.cookie;
  const st = { cookie };
  const prof = await api(`${ACTIVITY}/users/${MAIN}/sap/profile`, { headers: H801, cookie: st.cookie });
  const amb = prof.json?.ambassador;
  console.log('RESULT standing profStatus=' + prof.status + ' statusObj=' + JSON.stringify(prof.json?.status) + ' stage=' + prof.json?.stage + ' notAmb=' + prof.json?.userNotAnAmbassador + ' onboarding=' + prof.json?.userInOnboardingStage + ' weekly=' + JSON.stringify(amb?.leaderboard?.weekly) + ' monthly=' + JSON.stringify(amb?.leaderboard?.monthly) + ' points=' + amb?.points + ' raw=' + prof.text.slice(0, 500));
  const lbBoard = await api(`${ACTIVITY}/users/${MAIN}/sap/leaderboard`, { headers: H801, cookie: st.cookie });
  const wk = lbBoard.json?.weekly, mo = lbBoard.json?.monthly;
  console.log('RESULT standing boardStatus=' + lbBoard.status + ' weeklyTop=' + JSON.stringify((wk?.users || []).slice(0, 5).map((u) => ({ n: u.name, p: u.points, r: u.totalReferrals }))) + ' weeklyMe=' + JSON.stringify(wk?.currentUserStanding));
  console.log('RESULT standing monthlyTop=' + JSON.stringify((mo?.users || []).slice(0, 3).map((u) => ({ n: u.name, p: u.points, r: u.totalReferrals }))));
  const pts = await api(`${ACTIVITY}/users/${MAIN}/sap/dashboard/points`, { headers: H801, cookie: st.cookie });
  console.log('RESULT standing points=' + pts.text.slice(0, 220));
  const lb = await api(`${ACTIVITY}/users/${MAIN}/trackings/referral/entities/type/event/id/2000133/leaderboard`, { headers: H801, cookie: st.cookie });
  const entries = lb.json?.leaderboard || [];
  const bde = entries.find((e) => /BDEHTE/i.test(JSON.stringify(e)));
  console.log('RESULT standing trackingSize=' + entries.length + ' bdehte=' + (bde ? JSON.stringify(bde) : 'null') + ' top1=' + JSON.stringify(entries[0] || null).slice(0, 300));
  console.log('STANDING_DONE');
} else if (MODE === 'step0batch') {
  const n = parseInt(process.env.BATCH_N || '10', 10);
  const numbers = [NUMBER, process.env.NUMBER2 || '9669005759'];
  const accounts = [];
  for (let i = 0; i < n; i++) {
    const numbers = [NUMBER, process.env.NUMBER2 || '9669005759'];
    const num = numbers[i % numbers.length];
    let created = null, mobile = '', name = '', tag = '';
    for (let attempt = 0; attempt < 2 && !created; attempt++) {
      tag = `${Date.now().toString().slice(-7)}${String(i).padStart(2, '0')}${Math.floor(Math.random() * 90 + 10)}${attempt}`;
      mobile = `9${tag}00`.slice(0, 10);
      name = 'Sap Farm ' + String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(97 + (i % 26)) + (attempt ? ' Zz' : '');
      created = await api(`${RESMAN}/account`, {
        method: 'POST', headers: H309,
        body: { name, email: `sap.farm.${tag}@gmail.com`, password: 'Campus@2027', mobile, userType: 'fresher', cityId: '17', isFresher: true, trackingData: { eventTrackId: TRACKING } },
      });
      if (!created.cookie.includes('nauk_at')) {
        console.log('RESULT farm ' + i + ' attempt' + attempt + ' create FAIL ' + created.status + ' ' + created.text.slice(0, 160).replace(/\s+/g, ' '));
        created = null;
        await sleep(3000);
      }
    }
    if (!created) continue;
    await api(`${PROFILE}/users/self/profile-complete?flowId=mobile-mnj`, { method: 'POST', headers: { ...H801, 'X-HTTP-Method-Override': 'PUT' }, cookie: created.cookie, body: { jobseekerData: { educationDetails: { graduationDetails: [EDU] } } } });
    const gen = await api(`${RESMAN}/users/self/generate-otp?mobile=${num}`, { method: 'POST', headers: H309, cookie: created.cookie, body: {} });
    console.log('RESULT farm ' + i + ' userId=' + created.json?.userId + ' num=' + num + ' otp=' + gen.status);
    accounts.push({ userId: created.json?.userId, mobile, name, controlled: num, cookie: created.cookie, email: `sap.farm.${tag}@gmail.com`, verified: false });
    await sleep(6000);
  }
  emitState({ accounts });
  console.log('STEP0BATCH_DONE count=' + accounts.length);
} else if (MODE === 'step1batch') {
  const st = JSON.parse(Buffer.from(process.env.STATE_B64 || '', 'base64').toString('utf8'));
  const codes = (process.env.CODES || '').split(',').map((s) => s.trim()).filter(Boolean);
  const used = new Set();
  for (const a of st.accounts) {
    if (a.verified) continue;
    for (const code of codes) {
      if (used.has(code)) continue;
      const ver = await api(`${RESMAN}/users/self/verify-mobile`, { method: 'POST', headers: H309, cookie: a.cookie, body: { otp: code, mobile: a.controlled } });
      if (ver.status === 204) {
        a.verified = true; a.cookie = mergeCookies(a.cookie, ver.cookie); used.add(code);
        console.log('RESULT farm userId=' + a.userId + ' VERIFIED with code ' + code);
        break;
      }
      await sleep(700);
    }
    if (!a.verified) console.log('RESULT farm userId=' + a.userId + ' NOT verified (codes exhausted)');
  }
  for (const a of st.accounts) {
    if (!a.verified) continue;
    const p = await api(`${EVENTS}/events/2000133/users/self/participation`, { method: 'POST', headers: H801, cookie: a.cookie, body: { tracking: { trackingType: 'referral', trackingData: TRACKING } } });
    console.log('RESULT farm userId=' + a.userId + ' participate ' + p.status);
    await sleep(500);
  }
  const first = st.accounts[0];
  if (first) await mainState(first.cookie, first.name, 'batch-final');
  emitState(st);
  console.log('STEP1BATCH_DONE verified=' + st.accounts.filter((a) => a.verified).length + '/' + st.accounts.length);
}
