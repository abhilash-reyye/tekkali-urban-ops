// After npm run build, run with Node, playwright-core and Chrome installed.
// All account and database calls are intercepted. No Supabase records are written.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const root = 'http://localhost:5191';

async function audit(browser) {
  const page = await browser.newPage({viewport: {width: 1366, height: 820}});
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.setDefaultTimeout(20000);
  await page.route('http://localhost:5191/**', route => {
    const path = new URL(route.request().url()).pathname;
    return path.startsWith('/assets/') ? route.fulfill({path:'dist'+path})
      : route.fulfill({path:'dist/index.html',contentType:'text/html'});
  });
  await page.route('**/*tile*/**',route=>route.abort());
  const now = new Date().toISOString();
  const user = { id:'officer-test', email:'audit@example.invalid', user_metadata:{}, app_metadata:{}, aud:'authenticated', created_at:now };
  let role = 'officer';
  let offline = true;
  const db = {
    workers: [{id:'roster',full_name:'Crew one',profile_id:'worker-test',department:'sanitation',availability_status:'available'}],
    reports: [{id:'uuid',case_id:'B',title:'Hospital drain',ward:'Ward 1',category:'Blocked drain',department:'drainage',
      severity:'critical',latitude:18.6015,longitude:84.2386,status:'reported',location_name:'Hospital',upvotes:0,created_at:now,updated_at:now}],
    inspection_locations: [{id:'D',name:'School gate',category:'School',department:'sanitation',latitude:18.6068,longitude:84.2308,
      last_inspected_at:new Date(Date.now()-90*86400000).toISOString(),frequency_days:30}],
    settings: [{key:'heavyRainExpected',value:true}],
    inspections: [], notifications: [], activity_log: [], work_orders: [],
  };
  await page.routeWebSocket('**/*', () => {});
  await page.route('**/auth/v1/**', route => route.fulfill({json:{
    access_token:'mock-access', refresh_token:'mock-refresh', expires_in:3600, token_type:'bearer',user
  }}));
  await page.route('**/rest/v1/**', route => {
    if (offline) return route.fulfill({status:403,json:{message:'mock offline'}});
    const request = route.request(), url = new URL(request.url()), table = url.pathname.split('/').pop();
    if (request.method()==='OPTIONS') return route.fulfill({status:204,headers:{
      'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'PATCH, POST, GET, OPTIONS'}});
    if (request.method()==='GET') {
      if (table==='profiles') return route.fulfill({json:{id:user.id,role,full_name:'Sample'}});
      if (table==='reports' && url.searchParams.has('case_id')) return route.fulfill({json:{id:'uuid'}});
      return route.fulfill({json:db[table] || []});
    }
    const body = request.postDataJSON();
    if (request.method()==='PATCH') Object.assign(db[table][0],body);
    else db[table].push({created_at:now,inspected_at:new Date().toISOString(),...body});
    return route.fulfill({json:{id:'uuid'}});
  });
  const button = name => page.getByRole('button',{name,exact:true}).first();
  const nav = name => page.locator('.top-nav').getByText(name,{exact:true}).click();
  await page.goto(root,{waitUntil:'domcontentloaded'});
  await page.locator('.feed-actions').getByText('Log in to report').waitFor();
  assert.equal(await button('Assignments').count(),0);
  console.log('Demo guest remains read only');
  offline = false;
  async function login() {
    await page.goto(root+'/login',{waitUntil:'domcontentloaded'});
    await page.fill('#email',user.email);
    await page.fill('#password','sample-only');
    await page.locator('button[type=submit]').click();
    await page.waitForURL(root+'/');
  }
  await login();
  for (const [name, section] of [
    ['Reports','reports'], ['Inspections','inspections'], ['Analytics','analytics'],
    ['Recurring Issues','recurring'], ['Government Land','land'], ['Settings','settings'], ['Operations Map','map']
  ]) {
    const direct = page.locator('.top-nav').getByRole('button',{name,exact:true});
    if (await direct.count()) await direct.click();
    else {
      await button('More sections').click();
      await page.locator('.nav-links').getByRole('button',{name,exact:true}).first().click();
    }
    await page.locator('main[data-section='+section+']').waitFor();
  }
  console.log('All officer sections opened');
  await nav('Assignments');
  await page.getByText('70/100',{exact:true}).first().waitFor();
  await page.getByText('57/100',{exact:true}).first().waitFor();
  await page.getByText('Score breakdown').first().click();
  await page.getByText('0 citizen supports (+0)',{exact:true}).first().waitFor();
  await page.getByText('Score breakdown').first().click();
  await page.getByLabel('Availability for Crew one').selectOption('busy');
  await page.getByText('No department worker available').last().waitFor();
  await page.getByLabel('Availability for Crew one').selectOption('available');
  await button('Assign').click();
  assert(await button('Record and assign').isDisabled());
  await button('Keep reserve').click();
  assert.equal(db.work_orders.length,0);
  await button('Assign').click();
  await page.getByLabel('Override reason').fill('Emergency hospital entrance flooding');
  await button('Record and assign').click();
  await page.getByText('Recommended queue (1)').waitFor();
  assert.match(db.activity_log[0].note,/Emergency hospital entrance flooding/);
  assert.equal(db.activity_log[0].actor_id,user.id);
  assert.equal(db.work_orders[0].worker_id,'worker-test');
  console.log('Scores, availability, override cancellation, recorded authorization and order passed');
  await button('Schedule').click();
  await page.getByText(/1 of 1 slots covered/).waitFor();
  assert.equal(db.inspection_locations[0].assigned_worker,'worker-test');
  assert.equal(db.notifications[0].recipient_id,'worker-test');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('main[data-section=assignments]').waitFor();
  await page.getByText(/1 of 1 slots covered/).waitFor();
  await page.setViewportSize({width:390,height:820});
  await button('Reschedule').waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('Scheduled visit, notification, reload and mobile viewport passed');
  await page.setViewportSize({width:1366,height:820});
  role='field_worker';
  user.id='worker-test';
  await page.evaluate(()=>localStorage.clear());
  await login();
  await nav('My tasks');
  await page.getByText('Scheduled inspection — School gate',{exact:true}).waitFor();
  await button('Inspect').click();
  await button('Save inspection').click();
  await page.getByText('Inspection saved',{exact:true}).waitFor();
  assert.equal(db.inspections[0].worker_id,'worker-test');
  assert.equal(db.notifications.at(-1).recipient_role,'officer');
  await page.reload({waitUntil:'domcontentloaded'});
  await nav('My tasks');
  await button('Accept').waitFor();
  assert.equal(await button('Inspect').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Worker visit, completion, officer notification and refresh passed');
}
(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try { await audit(browser); } finally { await browser.close(); }
})();
