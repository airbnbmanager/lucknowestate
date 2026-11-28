const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const E = process.env;
const isVercel = Boolean(E.VERCEL);
const PORT = E.PORT || 3001;
const ADMIN = E.ADMIN_PASSWORD || 'admin123';
const DATA = E.DATA_DIR || (isVercel ? path.join('/tmp', 'lucknowestate_data') : path.join(__dirname, 'data'));
const PUB = path.join(__dirname, 'public');

fs.mkdirSync(DATA, { recursive: true });

// On Vercel serverless runtime, copy pre-seeded database to writable /tmp directory
if (isVercel) {
  const seedDbPath = path.join(__dirname, 'data', 'lucknowestate.db');
  const targetDbPath = path.join(DATA, 'lucknowestate.db');
  if (!fs.existsSync(targetDbPath) && fs.existsSync(seedDbPath)) {
    try {
      fs.copyFileSync(seedDbPath, targetDbPath);
      console.log('Seed database copied to /tmp for Vercel execution.');
    } catch (err) {
      console.error('Failed to copy seed db to /tmp:', err);
    }
  }
}

const db = new DatabaseSync(path.join(DATA, 'lucknowestate.db'));

try {
  db.exec(`PRAGMA journal_mode=${isVercel ? 'MEMORY' : 'WAL'};`);
} catch (e) {
  console.error('Pragma error:', e);
}

db.exec(`
CREATE TABLE IF NOT EXISTS callers(id TEXT PRIMARY KEY, name TEXT, pin_hash TEXT);
CREATE TABLE IF NOT EXISTS leads(
  id TEXT PRIMARY KEY,
  created_at TEXT,
  name TEXT,
  phone TEXT,
  email TEXT,
  interest TEXT,
  budget TEXT,
  message TEXT,
  property TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  referrer TEXT,
  landing TEXT,
  status TEXT DEFAULT 'new',
  assigned_to TEXT
);
CREATE TABLE IF NOT EXISTS calls(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id TEXT,
  caller_id TEXT,
  caller_name TEXT,
  at TEXT,
  outcome TEXT,
  note TEXT,
  next_follow_up TEXT
);
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  t TEXT,
  type TEXT,
  utm_source TEXT,
  utm_campaign TEXT,
  page TEXT
);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY,
  role TEXT,
  caller_id TEXT,
  expires INTEGER
);
CREATE TABLE IF NOT EXISTS properties(
  id TEXT PRIMARY KEY,
  title TEXT,
  slug TEXT,
  type TEXT,
  category TEXT,
  location TEXT,
  area TEXT,
  config TEXT,
  price TEXT,
  price_num INTEGER,
  emi TEXT,
  status TEXT,
  badge TEXT,
  featured INTEGER DEFAULT 1,
  image TEXT,
  gallery TEXT,
  video TEXT,
  highlights TEXT,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS plots(
  id TEXT PRIMARY KEY,
  project_id TEXT,
  project_name TEXT,
  block TEXT,
  plot_no TEXT,
  area_sqft INTEGER,
  dimensions TEXT,
  facing TEXT,
  road_width TEXT,
  price TEXT,
  price_num INTEGER,
  status TEXT DEFAULT 'vacant',
  badge TEXT
);
CREATE INDEX IF NOT EXISTS i1 ON leads(assigned_to);
CREATE INDEX IF NOT EXISTS i2 ON calls(lead_id);
CREATE INDEX IF NOT EXISTS i3 ON properties(category);
CREATE INDEX IF NOT EXISTS i4 ON plots(project_id, block);
`);

const q = (s, ...a) => db.prepare(s).all(...a);
const one = (s, ...a) => db.prepare(s).get(...a);
const run = (s, ...a) => db.prepare(s).run(...a);

const P_OBJ = r => {
  let gallery = [];
  let highlights = [];
  try { gallery = JSON.parse(r.gallery || '[]'); } catch { gallery = r.gallery ? [r.gallery] : []; }
  try { highlights = JSON.parse(r.highlights || '[]'); } catch { highlights = r.highlights ? r.highlights.split(',').map(s=>s.trim()) : []; }
  return {
    id: r.id,
    title: r.title,
    slug: r.slug,
    type: r.type,
    category: r.category,
    location: r.location,
    area: r.area,
    config: r.config,
    price: r.price,
    priceNum: r.price_num,
    emi: r.emi,
    status: r.status,
    badge: r.badge,
    featured: Boolean(r.featured),
    image: r.image,
    gallery,
    video: r.video || '',
    highlights
  };
};

const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const hash = pin => {
  const s = crypto.randomBytes(8).toString('hex');
  return s + ':' + crypto.scryptSync(pin, s, 32).toString('hex');
};
const check = (pin, h) => {
  try {
    const [s, x] = h.split(':');
    return crypto.timingSafeEqual(Buffer.from(x, 'hex'), crypto.scryptSync(pin, s, 32));
  } catch {
    return false;
  }
};
const clean = v => String(v == null ? '' : v).slice(0, 500);
const uid = () => crypto.randomUUID();

// Ensure initial callers exist in database
try {
  const callerCheck = one('SELECT COUNT(*) as c FROM callers');
  if (!callerCheck || callerCheck.c === 0) {
    run('INSERT OR IGNORE INTO callers VALUES(?,?,?)', 'caller-riya', 'Riya Sharma', hash('1234'));
    run('INSERT OR IGNORE INTO callers VALUES(?,?,?)', 'caller-amit', 'Amit Verma', hash('5678'));
  }

  const leadCheck = one('SELECT COUNT(*) as c FROM leads');
  if (!leadCheck || leadCheck.c === 0) {
    const riya = one("SELECT id FROM callers WHERE name='Riya Sharma'");
    const amit = one("SELECT id FROM callers WHERE name='Amit Verma'");
    const riyaId = riya ? riya.id : '';
    const amitId = amit ? amit.id : '';
    const now = Date.now();
    const iso = (msAgo = 0) => new Date(now - msAgo).toISOString();

    const sampleLeads = [
      {
        id: uid(),
        created_at: iso(3600000 * 2),
        name: 'Vikramaditya Singh',
        phone: '9839012345',
        email: 'vikram.singh@gmail.com',
        interest: 'Plot',
        budget: '50 Lakh–1 Cr',
        property: 'Greenwood Gated Plots (1,800 sq.ft)',
        message: 'Looking for LDA approved corner plot near Kisan Path.',
        utm_source: 'Google Search',
        assigned_to: riyaId,
        status: 'site-visit'
      },
      {
        id: uid(),
        created_at: iso(3600000 * 5),
        name: 'Dr. Anurag Mehrotra',
        phone: '9415098765',
        email: 'dr.anurag@apollo.org',
        interest: 'Villa',
        budget: '1 Cr–2.5 Cr',
        property: 'Royal Palms Luxury Villa (4 BHK)',
        message: 'Interested in gated community villa with private lawn.',
        utm_source: 'Meta Ads',
        assigned_to: amitId,
        status: 'interested'
      },
      {
        id: uid(),
        created_at: iso(3600000 * 12),
        name: 'Pooja Agarwal',
        phone: '9792112233',
        email: 'pooja.agarwal@outlook.com',
        interest: 'Flat',
        budget: '50 Lakh–1 Cr',
        property: 'Hazratganj High-Street Studio (2 BHK)',
        message: 'Family shifting from Kanpur. Looking for immediate possession.',
        utm_source: 'Instagram',
        assigned_to: riyaId,
        status: 'contacted'
      },
      {
        id: uid(),
        created_at: iso(3600000 * 20),
        name: 'Sandeep Srivastava',
        phone: '9450034567',
        email: 'sandeep.sri@tcs.com',
        interest: 'Commercial',
        budget: '1 Cr–2.5 Cr',
        property: 'Cyber Heights Tower B (Retail Showroom)',
        message: 'Need ground floor showroom on Vibhuti Khand main road.',
        utm_source: 'Direct',
        assigned_to: amitId,
        status: 'new'
      },
      {
        id: uid(),
        created_at: iso(3600000 * 48),
        name: 'Col. Rajeshwar Nath',
        phone: '9838045678',
        email: 'col.rajeshwar@army.in',
        interest: 'Plot',
        budget: '25–50 Lakh',
        property: 'Greenwood Gated Plots (1,200 sq.ft)',
        message: 'Token booked, registry scheduled next week.',
        utm_source: 'Referral',
        assigned_to: riyaId,
        status: 'won'
      }
    ];

    for (const lead of sampleLeads) {
      run(
        `INSERT INTO leads (id, created_at, name, phone, email, interest, budget, message, property, utm_source, assigned_to, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        lead.id, lead.created_at, lead.name, lead.phone, lead.email,
        lead.interest, lead.budget, lead.message, lead.property,
        lead.utm_source, lead.assigned_to, lead.status
      );
    }

    if (riyaId) {
      run(`INSERT INTO calls VALUES(?,?,?,?,?,?,?)`, uid(), sampleLeads[0].id, riyaId, 'Riya Sharma', iso(3600000), 'Site visit fixed', 'Site visit scheduled for Sunday 11 AM.', iso(-86400000 * 2));
      run(`INSERT INTO calls VALUES(?,?,?,?,?,?,?)`, uid(), sampleLeads[2].id, riyaId, 'Riya Sharma', iso(3600000 * 8), 'Call back requested', 'Discussed flat details. Client requested callback tomorrow at 3 PM.', iso(-86400000));
      run(`INSERT INTO calls VALUES(?,?,?,?,?,?,?)`, uid(), sampleLeads[4].id, riyaId, 'Riya Sharma', iso(3600000 * 24), 'Deal done', 'Token paid, advance registry papers ready.', null);
    }
    if (amitId) {
      run(`INSERT INTO calls VALUES(?,?,?,?,?,?,?)`, uid(), sampleLeads[1].id, amitId, 'Amit Verma', iso(3600000 * 3), 'Interested', 'Client interested in Sushant Golf City 4 BHK Villa. Shared brochure on WhatsApp.', iso(-86400000));
    }
  }
} catch (e) {
  console.error('Callers/leads init check:', e);
}

// Standard Property Catalog for Lucknow
const PROPERTIES = [
  {
    id: 'prop-1',
    title: 'Royal Palms Luxury Villa',
    slug: 'royal-palms-villa',
    type: 'Ghar / Villa',
    category: 'villa',
    location: 'Sushant Golf City, Shaheed Path',
    area: '2,400 sq.ft (Built-up 3,100 sq.ft)',
    config: '4 BHK Duplex Villa + Lawn',
    price: '₹ 1.85 Cr',
    priceNum: 18500000,
    emi: '₹ 1.25 L / mo*',
    status: 'Ready to Move',
    badge: 'RERA & LDA Verified',
    featured: true,
    image: 'https://images.unsplash.com/photo-1613977257363-707ba9348227?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1613977257363-707ba9348227?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1600566753376-12c8ab7fb75b?auto=format&fit=crop&w=1200&q=80'
    ],
    video: 'https://www.youtube.com/watch?v=F3z_Zc-E0Bw',
    highlights: ['Private Landscaped Lawn', 'Double Height Living Room', 'Clubhouse & Pool Access', 'Near Lulu Mall & Medanta', 'Immediate Registry']
  },
  {
    id: 'prop-2',
    title: 'Greenwood Gated Plots',
    slug: 'greenwood-plots',
    type: 'Plot',
    category: 'plot',
    location: 'Sultanpur Road, Near Kisan Path (Ring Road)',
    area: '1,200 – 2,500 sq.ft',
    config: 'LDA Zone Residential Plots',
    price: '₹ 28 Lakh*',
    priceNum: 2800000,
    emi: '₹ 22,000 / mo*',
    status: 'Ready for Construction',
    badge: 'Immediate Dakhil-Kharij',
    featured: true,
    image: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=1200&q=80'
    ],
    video: 'https://www.youtube.com/watch?v=1V_4-4P1JrA',
    highlights: ['40ft & 30ft Wide Damar Roads', 'Underground Electricity & Drainage', 'Boundary Gated Community with CCTV', 'SBI & HDFC Loan Approved', '10 Min to HCL IT City']
  },
  {
    id: 'prop-3',
    title: 'Skyline Heights Luxury Towers',
    slug: 'skyline-heights',
    type: 'Flat',
    category: 'flat',
    location: 'Gomti Nagar Extension, Shaheed Path',
    area: '1,780 – 2,450 sq.ft',
    config: '3 & 4 BHK + Servant Room',
    price: '₹ 95 Lakh*',
    priceNum: 9500000,
    emi: '₹ 68,000 / mo*',
    status: 'Possession Dec 2026',
    badge: 'Riverfront & Stadium View',
    featured: true,
    image: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80'
    ],
    video: 'https://www.youtube.com/watch?v=k5lqD2w6qYg',
    highlights: ['Infinity Pool on Rooftop', 'Walking distance from Ekana Cricket Stadium', 'Next to Phoenix Palassio', '3-Tier Biometric Security', 'Pre-Certified Green Building']
  },
  {
    id: 'prop-4',
    title: 'Nawab Greens Independent Floors',
    slug: 'nawab-greens',
    type: 'Flat',
    category: 'flat',
    location: 'Shaheed Path, Near Medanta Hospital',
    area: '1,650 sq.ft',
    config: '3 BHK Luxury Low-Rise (Stilt+4)',
    price: '₹ 78 Lakh*',
    priceNum: 7800000,
    emi: '₹ 56,000 / mo*',
    status: 'Ready to Move',
    badge: 'Direct Builder Pricing',
    featured: true,
    image: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3?auto=format&fit=crop&w=1200&q=80'
    ],
    video: 'https://www.youtube.com/watch?v=5z_oH1b0eKs',
    highlights: ['Dedicated Covered Parking with Lift', 'Italian Marble Flooring', '100% Power Backup', '3 Min to Medanta Super-specialty', 'Ready Registry']
  },
  {
    id: 'prop-5',
    title: 'Apex Boulevard High-Street Retail',
    slug: 'apex-boulevard',
    type: 'Commercial',
    category: 'commercial',
    location: 'Faizabad Road, Ayodhya Highway Corridor',
    area: '450 – 1,800 sq.ft',
    config: 'Double Height Showrooms & Anchor Shops',
    price: '₹ 68 Lakh*',
    priceNum: 6800000,
    emi: '₹ 52,000 / mo*',
    status: 'Under Construction',
    badge: 'High Rental Yield',
    featured: false,
    image: 'https://images.unsplash.com/photo-1577495508048-b635879837f1?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1577495508048-b635879837f1?auto=format&fit=crop&w=1200&q=80'
    ],
    video: 'https://www.youtube.com/watch?v=7p4g8aB0yX4',
    highlights: ['150ft Wide Main Highway Frontage', 'Glass Capsule Lifts & Escalators', 'High Footfall Catchment', 'Ideal for Clinics, Banks & Brands', 'RERA Registered']
  },
  {
    id: 'prop-6',
    title: 'Eldeco County Township Plots',
    slug: 'eldeco-county',
    type: 'Plot',
    category: 'plot',
    location: 'Vrindavan Yojna / Raebareli Road',
    area: '1,500 – 3,200 sq.ft',
    config: 'Freehold Residential Plots',
    price: '₹ 45 Lakh*',
    priceNum: 4500000,
    emi: '₹ 34,000 / mo*',
    status: 'Immediate Registry',
    badge: 'Bank Loan Pre-Approved',
    featured: false,
    image: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=900&q=80',
    gallery: [
      'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=1200&q=80'
    ],
    video: 'https://www.youtube.com/watch?v=8q_rF1x6q_o',
    highlights: ['Well Planned Township Infrastructure', 'Near SGPGI & Shaheed Path', 'Wide Tree-Lined Avenues', 'Gated Security 24x7', 'Direct Registry & Possession']
  }
];

// Ensure initial properties exist in database
try {
  const propCheck = one('SELECT COUNT(*) as c FROM properties');
  if (!propCheck || propCheck.c === 0) {
    for (const p of PROPERTIES) {
      run(
        `INSERT OR IGNORE INTO properties(id, title, slug, type, category, location, area, config, price, price_num, emi, status, badge, featured, image, gallery, video, highlights, created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        p.id, p.title, p.slug, p.type, p.category, p.location, p.area, p.config, p.price, p.priceNum, p.emi, p.status, p.badge, p.featured ? 1 : 0, p.image, JSON.stringify(p.gallery || []), p.video || '', JSON.stringify(p.highlights || []), new Date().toISOString()
      );
    }
  }
} catch (e) {
  console.error('Properties init check:', e);
}

const DEFAULT_PLOTS = [
  // Project 1: Greenwood Gated Township (Kisan Path & Sultanpur Road)
  { id: 'gw-a01', project_id: 'greenwood', project_name: 'Greenwood Gated Township (Kisan Path)', block: 'Block A', plot_no: 'A-01', area_sqft: 1800, dimensions: '30 x 60 ft', facing: 'East Facing', road_width: '50 ft Main Blvd', price: '₹ 41.4 Lakh', price_num: 4140000, status: 'vacant', badge: 'Corner Plot' },
  { id: 'gw-a02', project_id: 'greenwood', project_name: 'Greenwood Gated Township (Kisan Path)', block: 'Block A', plot_no: 'A-02', area_sqft: 1500, dimensions: '30 x 50 ft', facing: 'North Facing', road_width: '40 ft Road', price: '₹ 34.5 Lakh', price_num: 3450000, status: 'hold', badge: 'Token Received' },
  { id: 'gw-a03', project_id: 'greenwood', project_name: 'Greenwood Gated Township (Kisan Path)', block: 'Block A', plot_no: 'A-03', area_sqft: 1500, dimensions: '30 x 50 ft', facing: 'North Facing', road_width: '40 ft Road', price: '₹ 34.5 Lakh', price_num: 3450000, status: 'booked', badge: 'Allotted' },
  { id: 'gw-a04', project_id: 'greenwood', project_name: 'Greenwood Gated Township (Kisan Path)', block: 'Block A', plot_no: 'A-04', area_sqft: 1200, dimensions: '25 x 48 ft', facing: 'East Facing', road_width: '40 ft Road', price: '₹ 27.6 Lakh', price_num: 2760000, status: 'vacant', badge: 'Ready for Registry' },
  { id: 'gw-b01', project_id: 'greenwood', project_name: 'Greenwood Gated Township (Kisan Path)', block: 'Block B', plot_no: 'B-01', area_sqft: 2000, dimensions: '40 x 50 ft', facing: 'Park Facing', road_width: '40 ft Road', price: '₹ 46.0 Lakh', price_num: 4600000, status: 'vacant', badge: 'Central Park Facing' },
  { id: 'gw-b02', project_id: 'greenwood', project_name: 'Greenwood Gated Township (Kisan Path)', block: 'Block B', plot_no: 'B-02', area_sqft: 1500, dimensions: '30 x 50 ft', facing: 'Park Facing', road_width: '30 ft Road', price: '₹ 34.5 Lakh', price_num: 3450000, status: 'registered', badge: 'Dakhil Kharij Done' },
  { id: 'gw-b03', project_id: 'greenwood', project_name: 'Greenwood Gated Township (Kisan Path)', block: 'Block B', plot_no: 'B-03', area_sqft: 1200, dimensions: '25 x 48 ft', facing: 'West Facing', road_width: '30 ft Road', price: '₹ 27.6 Lakh', price_num: 2760000, status: 'vacant', badge: 'SBI Loan Approved' },
  { id: 'gw-b04', project_id: 'greenwood', project_name: 'Greenwood Gated Township (Kisan Path)', block: 'Block B', plot_no: 'B-04', area_sqft: 1000, dimensions: '25 x 40 ft', facing: 'East Facing', road_width: '30 ft Road', price: '₹ 23.0 Lakh', price_num: 2300000, status: 'vacant', badge: 'Budget Plot' },
  { id: 'gw-c01', project_id: 'greenwood', project_name: 'Greenwood Gated Township (Kisan Path)', block: 'Block C', plot_no: 'C-01', area_sqft: 1200, dimensions: '25 x 48 ft', facing: 'North Facing', road_width: '30 ft Road', price: '₹ 27.6 Lakh', price_num: 2760000, status: 'hold', badge: 'Under Verification' },
  { id: 'gw-c02', project_id: 'greenwood', project_name: 'Greenwood Gated Township (Kisan Path)', block: 'Block C', plot_no: 'C-02', area_sqft: 1000, dimensions: '25 x 40 ft', facing: 'East Facing', road_width: '30 ft Road', price: '₹ 23.0 Lakh', price_num: 2300000, status: 'booked', badge: 'Sold Out' },
  { id: 'gw-c03', project_id: 'greenwood', project_name: 'Greenwood Gated Township (Kisan Path)', block: 'Block C', plot_no: 'C-03', area_sqft: 1000, dimensions: '25 x 40 ft', facing: 'West Facing', road_width: '30 ft Road', price: '₹ 23.0 Lakh', price_num: 2300000, status: 'vacant', badge: 'Immediate Registry' },
  { id: 'gw-c04', project_id: 'greenwood', project_name: 'Greenwood Gated Township (Kisan Path)', block: 'Block C', plot_no: 'C-04', area_sqft: 800, dimensions: '20 x 40 ft', facing: 'East Facing', road_width: '30 ft Road', price: '₹ 18.4 Lakh', price_num: 1840000, status: 'vacant', badge: 'Compact Plot' },

  // Project 2: Awadh Greens Eco Valley (Faizabad Road Ayodhya Highway)
  { id: 'aw-a01', project_id: 'awadh-greens', project_name: 'Awadh Greens Eco Valley (Faizabad Road)', block: 'Block A', plot_no: 'A-101', area_sqft: 2400, dimensions: '40 x 60 ft', facing: 'Commercial Facing', road_width: '60 ft Expressway Road', price: '₹ 60.0 Lakh', price_num: 6000000, status: 'vacant', badge: 'Commercial Front' },
  { id: 'aw-a02', project_id: 'awadh-greens', project_name: 'Awadh Greens Eco Valley (Faizabad Road)', block: 'Block A', plot_no: 'A-102', area_sqft: 1800, dimensions: '30 x 60 ft', facing: 'East Facing', road_width: '40 ft Road', price: '₹ 45.0 Lakh', price_num: 4500000, status: 'booked', badge: 'Allotted' },
  { id: 'aw-a03', project_id: 'awadh-greens', project_name: 'Awadh Greens Eco Valley (Faizabad Road)', block: 'Block A', plot_no: 'A-103', area_sqft: 1500, dimensions: '30 x 50 ft', facing: 'North Facing', road_width: '40 ft Road', price: '₹ 37.5 Lakh', price_num: 3750000, status: 'vacant', badge: 'Corner Plot' },
  { id: 'aw-b01', project_id: 'awadh-greens', project_name: 'Awadh Greens Eco Valley (Faizabad Road)', block: 'Block B', plot_no: 'B-201', area_sqft: 1500, dimensions: '30 x 50 ft', facing: 'Park Facing', road_width: '30 ft Road', price: '₹ 37.5 Lakh', price_num: 3750000, status: 'hold', badge: 'Reserved' },
  { id: 'aw-b02', project_id: 'awadh-greens', project_name: 'Awadh Greens Eco Valley (Faizabad Road)', block: 'Block B', plot_no: 'B-202', area_sqft: 1200, dimensions: '25 x 48 ft', facing: 'East Facing', road_width: '30 ft Road', price: '₹ 30.0 Lakh', price_num: 3000000, status: 'vacant', badge: 'Ready to Build' },
  { id: 'aw-b03', project_id: 'awadh-greens', project_name: 'Awadh Greens Eco Valley (Faizabad Road)', block: 'Block B', plot_no: 'B-203', area_sqft: 1200, dimensions: '25 x 48 ft', facing: 'West Facing', road_width: '30 ft Road', price: '₹ 30.0 Lakh', price_num: 3000000, status: 'registered', badge: 'Registered' },
  { id: 'aw-c01', project_id: 'awadh-greens', project_name: 'Awadh Greens Eco Valley (Faizabad Road)', block: 'Block C', plot_no: 'C-301', area_sqft: 1000, dimensions: '25 x 40 ft', facing: 'North Facing', road_width: '30 ft Road', price: '₹ 25.0 Lakh', price_num: 2500000, status: 'vacant', badge: 'HDFC Approved' },
  { id: 'aw-c02', project_id: 'awadh-greens', project_name: 'Awadh Greens Eco Valley (Faizabad Road)', block: 'Block C', plot_no: 'C-302', area_sqft: 1000, dimensions: '25 x 40 ft', facing: 'East Facing', road_width: '30 ft Road', price: '₹ 25.0 Lakh', price_num: 2500000, status: 'vacant', badge: 'Direct Registry' },

  // Project 3: Eco Palms Residency (Raebareli Road & SGPGI)
  { id: 'ep-a01', project_id: 'eco-palms', project_name: 'Eco Palms Residency (Raebareli Road)', block: 'Block A', plot_no: 'P-01', area_sqft: 2000, dimensions: '40 x 50 ft', facing: 'North Facing', road_width: '40 ft Road', price: '₹ 44.0 Lakh', price_num: 4400000, status: 'vacant', badge: 'Gated Township' },
  { id: 'ep-a02', project_id: 'eco-palms', project_name: 'Eco Palms Residency (Raebareli Road)', block: 'Block A', plot_no: 'P-02', area_sqft: 1500, dimensions: '30 x 50 ft', facing: 'East Facing', road_width: '40 ft Road', price: '₹ 33.0 Lakh', price_num: 3300000, status: 'booked', badge: 'Sold Out' },
  { id: 'ep-b01', project_id: 'eco-palms', project_name: 'Eco Palms Residency (Raebareli Road)', block: 'Block B', plot_no: 'P-09', area_sqft: 1200, dimensions: '25 x 48 ft', facing: 'Park Facing', road_width: '30 ft Road', price: '₹ 26.4 Lakh', price_num: 2640000, status: 'vacant', badge: 'Near SGPGI' },
  { id: 'ep-b02', project_id: 'eco-palms', project_name: 'Eco Palms Residency (Raebareli Road)', block: 'Block B', plot_no: 'P-10', area_sqft: 1000, dimensions: '25 x 40 ft', facing: 'North Facing', road_width: '30 ft Road', price: '₹ 22.0 Lakh', price_num: 2200000, status: 'hold', badge: 'Under Token' }
];

// Ensure initial plots exist in database
try {
  const plotCheck = one('SELECT COUNT(*) as c FROM plots');
  if (!plotCheck || plotCheck.c === 0) {
    for (const pt of DEFAULT_PLOTS) {
      run(
        `INSERT OR IGNORE INTO plots(id, project_id, project_name, block, plot_no, area_sqft, dimensions, facing, road_width, price, price_num, status, badge)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        pt.id, pt.project_id, pt.project_name, pt.block, pt.plot_no, pt.area_sqft, pt.dimensions, pt.facing, pt.road_width, pt.price, pt.price_num, pt.status, pt.badge
      );
    }
  }
} catch (e) {
  console.error('Plots init check:', e);
}

const OUT = {
  'Phone nahi uthaya': 'contacted',
  'Baad mein call karein': 'contacted',
  'Interested': 'interested',
  'Site visit fixed': 'site-visit',
  'Deal done': 'won',
  'Interested nahi': 'lost',
  'Wrong number': 'lost'
};
const STAT = ['new', 'contacted', 'interested', 'site-visit', 'won', 'lost'];

const hits = new Map();
const rl = (k, max, ms) => {
  const n = Date.now(), h = (hits.get(k) || []).filter(t => n - t < ms);
  h.push(n);
  hits.set(k, h);
  return h.length <= max;
};

setInterval(() => {
  hits.clear();
  run('DELETE FROM sessions WHERE expires < ?', Date.now());
}, 36e5).unref();

const body = req => {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        return Promise.resolve(JSON.parse(req.body));
      } catch {
        return Promise.resolve({});
      }
    }
    return Promise.resolve(req.body);
  }
  return new Promise(r => {
    let b = '';
    req.on('data', c => {
      b += c;
      if (b.length > 1e5) req.destroy();
    });
    req.on('end', () => {
      try {
        r(JSON.parse(b));
      } catch {
        r({});
      }
    });
  });
};

const send = (res, c, d, t = 'application/json', h = {}) => {
  res.writeHead(c, {
    'Content-Type': t,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Auth-Token, Cookie',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    ...h
  });
  res.end(typeof d === 'string' || Buffer.isBuffer(d) ? d : JSON.stringify(d));
};

const ip = req => (((req.headers && req.headers['x-forwarded-for']) || (req.socket && req.socket.remoteAddress) || '127.0.0.1')).split(',')[0].trim();
const cookie = (req, n) => (((req.headers && (req.headers.cookie || req.headers.Cookie)) || '').split(/;\s*/).find(c => c.startsWith(n + '=')) || '').slice(n.length + 1);

const SESSION_SECRET = E.SESSION_SECRET || (ADMIN + '_lko_estate_secure_secret_2026_x9');

function signSession(data) {
  const payload = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySession(tokenStr) {
  if (!tokenStr || typeof tokenStr !== 'string') return null;
  const dotIndex = tokenStr.lastIndexOf('.');
  if (dotIndex === -1) return null;
  const payload = tokenStr.slice(0, dotIndex);
  const sig = tokenStr.slice(dotIndex + 1);
  if (!payload || !sig) return null;
  const expectedHmac = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (sig.length !== expectedHmac.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedHmac))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.exp && data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

const session = req => {
  let t = '';
  const auth = (req.headers && (req.headers.authorization || req.headers.Authorization)) || '';
  if (auth.startsWith('Bearer ')) {
    t = auth.slice(7).trim();
  } else if (auth && !auth.includes(' ')) {
    t = auth.trim();
  }
  if (!t && req.headers && (req.headers['x-auth-token'] || req.headers['x-token'])) {
    t = req.headers['x-auth-token'] || req.headers['x-token'];
  }
  if (!t) {
    t = cookie(req, 'lko');
  }

  if (!t) return null;
  const verified = verifySession(t);
  if (verified && verified.role) {
    return {
      role: verified.role,
      caller_id: verified.caller_id || '',
      name: verified.name || (verified.role === 'admin' ? 'Owner / Admin' : '')
    };
  }
  try {
    return one('SELECT * FROM sessions WHERE token=? AND expires>?', sha(t), Date.now());
  } catch {
    return null;
  }
};

const callsMap = () => {
  const m = {};
  q('SELECT * FROM calls ORDER BY id ASC').forEach(c => {
    (m[c.lead_id] = m[c.lead_id] || []).push({
      id: c.id,
      at: c.at,
      by: c.caller_name,
      outcome: c.outcome,
      note: c.note,
      next: c.next_follow_up
    });
  });
  return m;
};

const L = (r, m) => ({
  id: r.id,
  createdAt: r.created_at,
  name: r.name,
  phone: r.phone,
  email: r.email,
  interest: r.interest,
  budget: r.budget,
  message: r.message,
  property: r.property,
  utm_source: r.utm_source,
  utm_medium: r.utm_medium,
  utm_campaign: r.utm_campaign,
  referrer: r.referrer,
  landing: r.landing,
  status: r.status,
  assignedTo: r.assigned_to,
  calls: m[r.id] || []
});

function notify(l) {
  const t = `🏠 Lucknow Estate Nayi Lead:\n👤 ${l.name}\n📞 ${l.phone}\n📍 ${l.interest} | ${l.budget} | ${l.property}\n🌐 Source: ${l.utm_source} ${l.utm_campaign || ''}`;
  const j = (u, b, h = {}) =>
    fetch(u, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...h },
      body: JSON.stringify(b)
    }).catch(e => console.log('alert fail:', e.message));

  if (E.TG_TOKEN && E.TG_CHAT_ID) j(`https://api.telegram.org/bot${E.TG_TOKEN}/sendMessage`, { chat_id: E.TG_CHAT_ID, text: t });
  if (E.RESEND_API_KEY && E.ALERT_EMAIL) {
    j('https://api.resend.com/emails', {
      from: E.FROM_EMAIL || 'onboarding@resend.dev',
      to: [E.ALERT_EMAIL],
      subject: '🏠 Nayi Lead: ' + l.name + ' (' + l.phone + ')',
      text: t
    }, { Authorization: 'Bearer ' + E.RESEND_API_KEY });
  }
  if (E.WEBHOOK_URL) j(E.WEBHOOK_URL, { text: t, lead: l });
}

async function handle(req, res) {
  if (req.method === 'OPTIONS') {
    return send(res, 204, '');
  }

  const rawUrl = req.url || '/';
  const U = new URL(rawUrl, 'http://localhost:' + PORT);
  let p = U.searchParams.get('__route')
       || (req.query && req.query.__route)
       || req.headers['x-matched-path']
       || req.headers['x-invoke-path']
       || U.pathname;

  if (p === '/api/index.js' || p === '/api/index' || p === '/api' || p.startsWith('/api/[...')) {
    if (req.query && req.query.path) {
      const sub = Array.isArray(req.query.path) ? req.query.path.join('/') : req.query.path;
      p = '/api/' + sub;
    } else {
      const alt = U.searchParams.get('__route') || (req.query && req.query.__route) || req.headers['x-matched-path'] || req.headers['x-invoke-path'];
      if (alt && alt !== p) p = alt;
    }
  }

  if (p.includes('?')) {
    p = p.split('?')[0];
  }
  if (p.length > 1 && p.endsWith('/')) {
    p = p.slice(0, -1);
  }

  const I = ip(req);
  const M = req.method;

  if (p === '/health') return send(res, 200, { ok: true, app: 'Lucknow Estate', version: '2.0.0' });

  // Public Properties Catalog
  if (p === '/api/properties') {
    try {
      const list = q('SELECT * FROM properties ORDER BY featured DESC, created_at DESC');
      if (list && list.length > 0) {
        return send(res, 200, list.map(P_OBJ));
      }
    } catch (e) {
      console.error('Fetch properties db error:', e);
    }
    return send(res, 200, PROPERTIES);
  }

  // Public Plots Availability Catalog (Real-time Inventory Grid)
  if (p === '/api/plots') {
    const proj = U.searchParams.get('project');
    const blk = U.searchParams.get('block');
    let list = [];
    try {
      if (proj && blk) {
        list = q('SELECT * FROM plots WHERE project_id=? AND block=? ORDER BY plot_no ASC', proj, blk);
      } else if (proj) {
        list = q('SELECT * FROM plots WHERE project_id=? ORDER BY block ASC, plot_no ASC', proj);
      } else {
        list = q('SELECT * FROM plots ORDER BY project_id ASC, block ASC, plot_no ASC');
      }
    } catch (e) {
      console.error('Fetch plots db error:', e);
    }
    if (!list || list.length === 0) list = DEFAULT_PLOTS;
    if (proj) list = list.filter(pt => pt.project_id === proj || pt.projectId === proj);
    if (blk) list = list.filter(pt => pt.block === blk);

    const summary = {
      total: list.length,
      vacant: list.filter(pt => pt.status === 'vacant').length,
      hold: list.filter(pt => pt.status === 'hold').length,
      booked: list.filter(pt => pt.status === 'booked').length,
      registered: list.filter(pt => pt.status === 'registered').length
    };
    return send(res, 200, { plots: list, summary });
  }

  // Create Lead
  if (M === 'POST' && p === '/api/leads') {
    if (!rl('lead' + I, 60, 36e5)) return send(res, 429, { error: 'Bahut zyada requests, thodi der baad try karein' });
    const b = await body(req);
    const phone = clean(b.phone).replace(/[^\d+]/g, '');
    if (!clean(b.name).trim() || phone.length < 10) {
      return send(res, 400, { error: 'Kripya apna naam aur 10-digit mobile number bharein' });
    }

    // Auto assign round-robin to caller with least open leads
    const c = one(
      `SELECT c.id FROM callers c ORDER BY (SELECT COUNT(*) FROM leads l WHERE l.assigned_to=c.id AND l.status NOT IN('won','lost')) ASC LIMIT 1`
    );

    const isAssociate = Boolean(b.isAssociate);
    const l = {
      id: uid(),
      name: clean(b.name),
      phone,
      email: clean(b.email),
      interest: isAssociate ? 'Channel Partner / Associate' : (clean(b.interest) || 'Plot'),
      budget: isAssociate ? 'Partner Network' : (clean(b.budget) || 'Budget'),
      message: isAssociate
        ? `Channel Partner Application | Locality: ${clean(b.locality || 'Lucknow')} | Exp: ${clean(b.experience || 'New')} | RERA: ${clean(b.rera || 'N/A')}`
        : clean(b.message),
      property: clean(b.property || (isAssociate ? 'Channel Partner Network' : 'General Inquiry')),
      utm_source: clean(b.utm_source) || (isAssociate ? 'Channel Partner Form' : 'direct'),
      utm_medium: clean(b.utm_medium) || '',
      utm_campaign: clean(b.utm_campaign) || '',
      referrer: clean(b.referrer) || '',
      landing: clean(b.landing) || ''
    };

    run(
      'INSERT INTO leads VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      l.id,
      new Date().toISOString(),
      l.name,
      l.phone,
      l.email,
      l.interest,
      l.budget,
      l.message,
      l.property,
      l.utm_source,
      l.utm_medium,
      l.utm_campaign,
      l.referrer,
      l.landing,
      'new',
      c ? c.id : ''
    );

    notify(l);
    return send(res, 200, { ok: true, lead_id: l.id, assigned: Boolean(c) });
  }

  // Track Traffic & Events
  if (M === 'POST' && p === '/api/track') {
    if (!rl('trk' + I, 1000, 36e5)) return send(res, 429, {});
    const b = await body(req);
    run(
      'INSERT INTO events(t,type,utm_source,utm_campaign,page) VALUES(?,?,?,?,?)',
      new Date().toISOString(),
      clean(b.type),
      clean(b.utm_source) || 'direct',
      clean(b.utm_campaign),
      clean(b.page)
    );
    return send(res, 200, { ok: true });
  }

  // Auth Login (Admin or Caller)
  if (M === 'POST' && p === '/api/login') {
    if (!rl('login' + I, 60, 9e5)) return send(res, 429, { error: 'Bahut koshish ho chuki, 15 min baad try karein' });
    const b = await body(req);
    let s = null;

    if (b.role === 'admin') {
      const inputPass = String(b.password || '');
      if (crypto.timingSafeEqual(Buffer.from(sha(inputPass)), Buffer.from(sha(ADMIN)))) {
        s = { role: 'admin', caller_id: '', name: 'Owner / Admin' };
      }
    } else {
      const c = one('SELECT * FROM callers WHERE lower(name)=?', clean(b.name).trim().toLowerCase());
      if (c && check(clean(b.password).trim(), c.pin_hash)) {
        s = { role: 'caller', caller_id: c.id, name: c.name };
      }
    }

    if (!s) return send(res, 401, { error: 'Naam ya PIN/Password galat hai' });

    const tok = signSession({
      role: s.role,
      caller_id: s.caller_id || '',
      name: s.name,
      exp: Date.now() + 6048e5
    });

    try {
      run('INSERT OR REPLACE INTO sessions VALUES(?,?,?,?)', sha(tok), s.role, s.caller_id || '', Date.now() + 6048e5);
    } catch {}

    const isSecure = req.headers['x-forwarded-proto'] === 'https' || isVercel;
    return send(
      res,
      200,
      { ok: true, role: s.role, name: s.name, token: tok },
      'application/json',
      { 'Set-Cookie': `lko=${tok}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${isSecure ? '; Secure' : ''}` }
    );
  }

  // Auth Logout
  if (p === '/api/logout') {
    const t = cookie(req, 'lko');
    if (t) {
      try { run('DELETE FROM sessions WHERE token=?', sha(t)); } catch {}
    }
    return send(res, 200, { ok: true }, 'application/json', {
      'Set-Cookie': 'lko=; HttpOnly; Path=/; Max-Age=0'
    });
  }

  // Auth Current Session Check
  if (p === '/api/me') {
    const s = session(req);
    if (!s) return send(res, 401, { error: 'not_authenticated' });
    let callerName = s.name;
    if (!callerName && s.caller_id) {
      try {
        const c = one('SELECT name FROM callers WHERE id=?', s.caller_id);
        if (c) callerName = c.name;
      } catch {}
    }
    return send(res, 200, {
      role: s.role,
      name: callerName || (s.role === 'admin' ? 'Owner / Admin' : 'Telecaller'),
      callerId: s.caller_id || ''
    });
  }

  // Caller Panel API Endpoints
  if (p.startsWith('/api/caller/')) {
    const s = session(req);
    if (!s || s.role !== 'caller') return send(res, 401, { error: 'Login required as telecaller' });

    let c = s.caller_id ? one('SELECT * FROM callers WHERE id=?', s.caller_id) : null;
    if (!c && s.name) {
      c = one('SELECT * FROM callers WHERE lower(name)=?', s.name.trim().toLowerCase());
    }
    if (!c) {
      const cid = s.caller_id || 'caller-' + clean(s.name).toLowerCase().replace(/[^a-z0-9]/g, '');
      try {
        run('INSERT OR IGNORE INTO callers VALUES(?,?,?)', cid, s.name, hash('1234'));
        c = one('SELECT * FROM callers WHERE id=? OR lower(name)=?', cid, s.name.trim().toLowerCase());
      } catch {}
    }
    if (!c) return send(res, 401, { error: 'Telecaller account not found' });

    if (p === '/api/caller/leads') {
      const m = callsMap();
      const leads = q('SELECT * FROM leads WHERE assigned_to=? ORDER BY created_at DESC', c.id).map(r => L(r, m));
      return send(res, 200, leads);
    }

    if (M === 'POST' && p === '/api/caller/call') {
      const b = await body(req);
      const x = one('SELECT id FROM leads WHERE id=? AND assigned_to=?', clean(b.id), c.id);
      if (!x || !OUT[b.outcome]) return send(res, 400, { error: 'Invalid call record' });

      const nx = /^\d{4}-\d{2}-\d{2}$/.test(b.next || '') ? b.next : '';
      run(
        'INSERT INTO calls(lead_id,caller_id,caller_name,at,outcome,note,next_follow_up) VALUES(?,?,?,?,?,?,?)',
        x.id,
        c.id,
        c.name,
        new Date().toISOString(),
        b.outcome,
        clean(b.note),
        nx
      );
      run('UPDATE leads SET status=? WHERE id=?', OUT[b.outcome], x.id);
      return send(res, 200, { ok: true });
    }
  }

  // Admin Dashboard API Endpoints
  if (p.startsWith('/api/admin/')) {
    const s = session(req);
    if (!s || s.role !== 'admin') return send(res, 401, { error: 'Unauthorized: Admin access required' });

    if (p === '/api/admin/data') {
      const days = Math.min(Math.max(+U.searchParams.get('days') || 7, 1), 365);
      const since = new Date(Date.now() - days * 864e5).toISOString();
      const m = callsMap();

      const cc = (c, o) => `(SELECT COUNT(*) FROM calls WHERE caller_id=c.id AND at>=?${o ? " AND outcome='" + o + "'" : ''})`;
      const callers = q(
        `SELECT c.id, c.name,
          (SELECT COUNT(*) FROM leads WHERE assigned_to=c.id) assigned,
          (SELECT COUNT(*) FROM leads WHERE assigned_to=c.id AND status='new') pending,
          ${cc(1)} calls,
          ${cc(1, 'Interested')} interested,
          ${cc(1, 'Site visit fixed')} visits,
          ${cc(1, 'Deal done')} won
         FROM callers c`,
        since,
        since,
        since,
        since
      );

      const sources = q(
        `SELECT s source, SUM(v) visits, SUM(l) leads
         FROM (
           SELECT utm_source s, COUNT(*) v, 0 l FROM events WHERE type='pageview' GROUP BY 1
           UNION ALL
           SELECT utm_source, 0, COUNT(*) FROM leads GROUP BY 1
         ) GROUP BY s ORDER BY leads DESC`
      );

      const allLeads = q('SELECT * FROM leads ORDER BY created_at DESC').map(r => L(r, m));
      return send(res, 200, { leads: allLeads, callers, sources });
    }

    if (p === '/api/admin/export') {
      const m = callsMap();
      const l = q('SELECT * FROM leads ORDER BY created_at DESC').map(r => ({
        ...r,
        calls: (m[r.id] || []).map(c => `${c.by} (${c.outcome}): ${c.note} [Follow-up: ${c.next || 'N/A'}]`).join(' | ')
      }));
      const k = Object.keys(l[0] || { id: 1, name: 1, phone: 1, status: 1 });
      const csv = [k.join(',')].concat(
        l.map(r => k.map(c => '"' + String(r[c] || '').replace(/"/g, '""') + '"').join(','))
      ).join('\n');
      return send(res, 200, csv, 'text/csv; charset=utf-8', {
        'Content-Disposition': 'attachment; filename="lucknow_estate_leads.csv"'
      });
    }

    const b = await body(req);

    if (p === '/api/admin/status' && STAT.includes(b.status)) {
      run('UPDATE leads SET status=? WHERE id=?', b.status, clean(b.id));
      return send(res, 200, { ok: true });
    }

    if (p === '/api/admin/assign') {
      run('UPDATE leads SET assigned_to=? WHERE id=?', clean(b.callerId), clean(b.id));
      return send(res, 200, { ok: true });
    }

    if (p === '/api/admin/callers') {
      if (!clean(b.name).trim() || clean(b.pin).trim().length < 4) {
        return send(res, 400, { error: 'Caller ka naam aur 4+ digit PIN dein' });
      }
      if (one('SELECT id FROM callers WHERE lower(name)=?', clean(b.name).trim().toLowerCase())) {
        return send(res, 400, { error: 'Is naam ka caller pehle se maujood hai' });
      }
      run('INSERT INTO callers VALUES(?,?,?)', uid(), clean(b.name).trim(), hash(clean(b.pin).trim()));
      return send(res, 200, { ok: true });
    }

    if (p === '/api/admin/callers/pin') {
      if (clean(b.pin).trim().length < 4) return send(res, 400, { error: 'PIN kam se kam 4 digit hona chahiye' });
      run('UPDATE callers SET pin_hash=? WHERE id=?', hash(clean(b.pin).trim()), clean(b.id));
      run('DELETE FROM sessions WHERE caller_id=?', clean(b.id));
      return send(res, 200, { ok: true });
    }

    if (p === '/api/admin/callers/remove') {
      const id = clean(b.id);
      run("UPDATE leads SET assigned_to='' WHERE assigned_to=?", id);
      run('DELETE FROM sessions WHERE caller_id=?', id);
      run('DELETE FROM callers WHERE id=?', id);
      return send(res, 200, { ok: true });
    }

    // Plot Inventory Management Endpoint
    if (p === '/api/admin/plots/status') {
      const validStatuses = ['vacant', 'hold', 'booked', 'registered'];
      const newStatus = clean(b.status).toLowerCase();
      if (!validStatuses.includes(newStatus)) {
        return send(res, 400, { error: 'Invalid plot status. Must be vacant, hold, booked, or registered.' });
      }
      run('UPDATE plots SET status=? WHERE id=?', newStatus, clean(b.id));
      return send(res, 200, { ok: true, id: b.id, status: newStatus });
    }

    // Property Catalog Management Endpoints
    if (M === 'POST' && p === '/api/admin/properties') {
      const id = 'prop-' + Date.now();
      const title = clean(b.title).trim();
      if (!title) return send(res, 400, { error: 'Property title required' });
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 80);
      const category = ['plot', 'villa', 'flat', 'commercial'].includes(clean(b.category)) ? clean(b.category) : 'plot';
      const type = clean(b.type) || (category === 'plot' ? 'Plot' : category === 'villa' ? 'Ghar / Villa' : category === 'flat' ? 'Flat' : 'Commercial');
      const location = clean(b.location) || 'Lucknow';
      const area = clean(b.area) || '1,000 sq.ft';
      const config = clean(b.config) || 'Residential';
      const price = clean(b.price) || 'Price on Request';
      const price_num = +b.priceNum || +b.price_num || 0;
      const emi = clean(b.emi) || '';
      const status = clean(b.status) || 'Ready to Move';
      const badge = clean(b.badge) || 'Verified';
      const image = clean(b.image) || 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=900&q=80';
      const gallery = JSON.stringify(Array.isArray(b.gallery) ? b.gallery : (clean(b.gallery) ? clean(b.gallery).split(/[\n,]+/).map(s=>s.trim()).filter(Boolean) : [image]));
      const video = clean(b.video) || '';
      const highlights = JSON.stringify(Array.isArray(b.highlights) ? b.highlights : (clean(b.highlights) ? clean(b.highlights).split(/[\n,]+/).map(s=>s.trim()).filter(Boolean) : []));

      run(
        `INSERT INTO properties(id, title, slug, type, category, location, area, config, price, price_num, emi, status, badge, featured, image, gallery, video, highlights, created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, title, slug, type, category, location, area, config, price, price_num, emi, status, badge, 1, image, gallery, video, highlights, new Date().toISOString()
      );
      return send(res, 200, { ok: true, id });
    }

    if (M === 'POST' && p === '/api/admin/properties/edit') {
      const id = clean(b.id);
      if (!id) return send(res, 400, { error: 'Property id required' });
      const title = clean(b.title).trim();
      const category = ['plot', 'villa', 'flat', 'commercial'].includes(clean(b.category)) ? clean(b.category) : 'plot';
      const type = clean(b.type) || (category === 'plot' ? 'Plot' : category === 'villa' ? 'Ghar / Villa' : category === 'flat' ? 'Flat' : 'Commercial');
      const location = clean(b.location) || 'Lucknow';
      const area = clean(b.area) || '1,000 sq.ft';
      const config = clean(b.config) || 'Residential';
      const price = clean(b.price) || 'Price on Request';
      const price_num = +b.priceNum || +b.price_num || 0;
      const emi = clean(b.emi) || '';
      const status = clean(b.status) || 'Ready to Move';
      const badge = clean(b.badge) || 'Verified';
      const image = clean(b.image);
      const gallery = JSON.stringify(Array.isArray(b.gallery) ? b.gallery : (clean(b.gallery) ? clean(b.gallery).split(/[\n,]+/).map(s=>s.trim()).filter(Boolean) : [image]));
      const video = clean(b.video) || '';
      const highlights = JSON.stringify(Array.isArray(b.highlights) ? b.highlights : (clean(b.highlights) ? clean(b.highlights).split(/[\n,]+/).map(s=>s.trim()).filter(Boolean) : []));

      run(
        `UPDATE properties SET title=?, type=?, category=?, location=?, area=?, config=?, price=?, price_num=?, emi=?, status=?, badge=?, image=?, gallery=?, video=?, highlights=? WHERE id=?`,
        title, type, category, location, area, config, price, price_num, emi, status, badge, image, gallery, video, highlights, id
      );
      return send(res, 200, { ok: true });
    }

    if (M === 'POST' && p === '/api/admin/properties/delete') {
      run('DELETE FROM properties WHERE id=?', clean(b.id));
      return send(res, 200, { ok: true });
    }

    return send(res, 404, { error: 'Admin API route not found' });
  }

  // Ensure unmatched API routes return JSON 404, never index.html!
  if (p.startsWith('/api/') || p === '/api') {
    return send(res, 404, { error: `API route not found: ${p}` });
  }

  // Static File Serving
  let fp = path.join(PUB, p === '/' ? 'index.html' : p);
  if (!fp.startsWith(PUB) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
    fp = path.join(PUB, 'index.html');
  }

  const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon'
  };

  send(res, 200, fs.readFileSync(fp), MIME[path.extname(fp)] || 'application/octet-stream');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(e => {
    console.error('Server error:', e);
    send(res, 500, { error: 'Internal Server Error' });
  });
});

module.exports = handle;

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`====================================================`);
    console.log(`🏰 Lucknow Estate Portal & CRM is Running!`);
    console.log(`🌐 Public Website : http://localhost:${PORT}`);
    console.log(`📞 Caller CRM     : http://localhost:${PORT}/caller.html`);
    console.log(`📊 Admin Dashboard: http://localhost:${PORT}/admin.html`);
    console.log(`🔑 Admin Password : ${ADMIN}`);
    console.log(`====================================================`);
  });
}
