const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

const DB_PATH = process.env.VERCEL
  ? path.join('/tmp', 'db.json')
  : path.join(__dirname, '../data/db.json');

// Ensure data directory exists locally
if (!process.env.VERCEL && !fs.existsSync(path.dirname(DB_PATH))) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
}

if (!process.env.VERCEL && !fs.existsSync(DB_PATH)) {
  fs.writeFileSync(DB_PATH, JSON.stringify({
    users: [],
    orders: [],
    activities: [],
    menu: [
      {
        _id: '65c1bc25c27803a123456781',
        name: 'Special Tandoori Chai',
        tag: 'Bestseller',
        category: 'Beverages',
        price: 75,
        emoji: '☕',
        visible: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        _id: '65c1bc25c27803a123456782',
        name: 'Gourmet Avocado Toast',
        tag: "Chef's Pick",
        category: 'Mains',
        price: 220,
        emoji: '🥑',
        visible: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    reservations: [],
    contacts: [],
    subscribers: [],
    posts: [
      {
        _id: '65c1bc25c27803a123456791',
        title: 'Brewing the Perfect Cup at Home',
        excerpt: 'Learn the secrets of temperature, grind size, and water ratios for coffee masterclass.',
        status: 'published',
        date: '2026-06-21',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    settings: [
      {
        key: 'seo',
        value: {
          title: "Raj's Cafe — Live Aroma & Ambiance",
          description: "Experience artisan coffee and authentic gourmet delights at Raj's Cafe, New Delhi.",
          keywords: 'coffee, cafe, new delhi, gourmet',
        },
      },
      {
        key: 'design',
        value: { color: '#C9A84C' },
      },
      {
        key: 'hours',
        value: [
          { day: 'Monday – Friday', open: '08:00', close: '22:00', closed: false },
          { day: 'Saturday', open: '07:00', close: '23:00', closed: false },
          { day: 'Sunday', open: '07:00', close: '23:00', closed: false },
          { day: 'Public Holidays', open: '08:00', close: '20:00', closed: false },
        ],
      },
    ],
  }, null, 2));
}

function readDb() {
  try {
    if (!fs.existsSync(DB_PATH)) return {};
    const data = fs.readFileSync(DB_PATH, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    console.error('Error reading fallback DB:', err);
    return {};
  }
}

function writeDb(data) {
  try {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error('Error writing fallback DB:', err);
  }
}

function applySelect(doc, selectStr) {
  if (!doc || !selectStr) return doc;
  const fields = selectStr.trim().split(/\s+/);
  const excludes = fields.filter((f) => f.startsWith('-')).map((f) => f.slice(1));
  const includes = fields.filter((f) => !f.startsWith('-'));

  if (excludes.length > 0) {
    const copy = { ...doc };
    for (const f of excludes) delete copy[f];
    return copy;
  }
  if (includes.length > 0) {
    const copy = { _id: doc._id };
    for (const f of includes) {
      if (f in doc) copy[f] = doc[f];
    }
    return copy;
  }
  return doc;
}

function createFallbackModel(collectionName) {
  function Model(data = {}) {
    this._id = data._id || Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = data.updatedAt || new Date().toISOString();
    Object.assign(this, data);
    if (collectionName === 'activities' && !this.timestamp) {
      this.timestamp = this.createdAt;
    }
    if (collectionName === 'users') {
      if (typeof this.email === 'string') this.email = this.email.trim().toLowerCase();
      if (!this.role) this.role = 'customer';
    }
    if (collectionName === 'orders' && !this.status) {
      this.status = 'Pending';
    }
  }

  Model.prototype.save = async function () {
    const db = readDb();
    if (!db[collectionName]) db[collectionName] = [];

    if (collectionName === 'users') {
      if (typeof this.email === 'string') this.email = this.email.trim().toLowerCase();
      if (!this.role) this.role = 'customer';
      if (this.password && !this.password.startsWith('$2a$') && !this.password.startsWith('$2b$')) {
        this.password = await bcrypt.hash(this.password, 12);
      }
    }

    const index = db[collectionName].findIndex((x) => x._id === this._id);
    this.updatedAt = new Date().toISOString();
    const plain = { ...this };
    if (index !== -1) {
      db[collectionName][index] = plain;
    } else {
      db[collectionName].push(plain);
    }
    writeDb(db);
    return new Model(plain);
  };

  if (collectionName === 'users') {
    Model.prototype.comparePassword = async function (candidatePassword) {
      return bcrypt.compare(candidatePassword, this.password);
    };
  }

  Model.create = async function (data) {
    if (Array.isArray(data)) {
      const results = [];
      for (const item of data) {
        const instance = new Model(item);
        results.push(await instance.save());
      }
      return results;
    }
    const instance = new Model(data);
    return instance.save();
  };

  Model.insertMany = Model.create;

  class Query {
    constructor(execFn, isSingle = false) {
      this.execFn = execFn;
      this.isSingle = isSingle;
      this.modifiers = [];
      this.selectStr = null;
    }

    select(str) {
      this.selectStr = str;
      return this;
    }

    populate() {
      return this;
    }

    sort(sortOpt) {
      this.modifiers.push((list) => {
        if (!Array.isArray(list)) return list;
        if (typeof sortOpt === 'object') {
          const key = Object.keys(sortOpt)[0];
          const order = sortOpt[key];
          return [...list].sort((a, b) => {
            const valA = a[key] || a.createdAt || '';
            const valB = b[key] || b.createdAt || '';
            if (valA < valB) return order === -1 ? 1 : -1;
            if (valA > valB) return order === -1 ? -1 : 1;
            return 0;
          });
        }
        return list;
      });
      return this;
    }

    limit(n) {
      this.modifiers.push((list) => (Array.isArray(list) ? list.slice(0, n) : list));
      return this;
    }

    skip(n) {
      this.modifiers.push((list) => (Array.isArray(list) ? list.slice(n) : list));
      return this;
    }

    lean() {
      return this;
    }

    async exec() {
      let result = this.execFn();
      for (const mod of this.modifiers) {
        result = mod(result);
      }
      if (this.selectStr) {
        if (Array.isArray(result)) {
          result = result.map((doc) => new Model(applySelect(doc, this.selectStr)));
        } else if (result) {
          result = new Model(applySelect(result, this.selectStr));
        }
      }
      return result;
    }

    then(resolve, reject) {
      return this.exec().then(resolve, reject);
    }
  }

  function matches(item, query) {
    if (!query || Object.keys(query).length === 0) return true;
    for (const key in query) {
      if (query[key] === undefined) continue;
      if (key === 'email' && collectionName === 'users') {
        if (String(query[key]).trim().toLowerCase() !== String(item[key] || '').trim().toLowerCase()) return false;
      } else if (String(query[key]) !== String(item[key])) {
        return false;
      }
    }
    return true;
  }

  Model.find = function (query = {}) {
    return new Query(() => {
      const db = readDb();
      const list = db[collectionName] || [];
      const filtered = list.filter((item) => matches(item, query));
      return filtered.map((item) => new Model(item));
    });
  };

  Model.findOne = function (query = {}) {
    return new Query(() => {
      const db = readDb();
      const list = db[collectionName] || [];
      const found = list.find((item) => matches(item, query));
      return found ? new Model(found) : null;
    }, true);
  };

  Model.findById = function (id) {
    return new Query(() => {
      const db = readDb();
      const list = db[collectionName] || [];
      const found = list.find((item) => String(item._id) === String(id));
      return found ? new Model(found) : null;
    }, true);
  };

  Model.findByIdAndUpdate = async function (id, update) {
    const db = readDb();
    if (!db[collectionName]) db[collectionName] = [];
    const index = db[collectionName].findIndex((item) => String(item._id) === String(id));
    if (index === -1) return null;

    const cleanUpdate = { ...(update.$set || update) };
    delete cleanUpdate._id;
    delete cleanUpdate.id;

    const current = db[collectionName][index];
    const updated = {
      ...current,
      ...cleanUpdate,
      updatedAt: new Date().toISOString(),
    };
    db[collectionName][index] = updated;
    writeDb(db);
    return new Model(updated);
  };

  Model.findByIdAndDelete = async function (id) {
    const db = readDb();
    if (!db[collectionName]) db[collectionName] = [];
    const index = db[collectionName].findIndex((item) => String(item._id) === String(id));
    if (index === -1) return null;
    const deleted = db[collectionName].splice(index, 1)[0];
    writeDb(db);
    return new Model(deleted);
  };

  Model.findOneAndUpdate = async function (query, update, options = {}) {
    const db = readDb();
    if (!db[collectionName]) db[collectionName] = [];
    const index = db[collectionName].findIndex((item) => matches(item, query));
    const cleanUpdate = { ...(update.$set || update) };
    delete cleanUpdate._id;
    delete cleanUpdate.id;

    if (index === -1) {
      if (options.upsert) {
        const newItem = {
          _id: Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join(''),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          ...query,
          ...cleanUpdate,
        };
        db[collectionName].push(newItem);
        writeDb(db);
        return new Model(newItem);
      }
      return null;
    }

    const current = db[collectionName][index];
    const updated = {
      ...current,
      ...cleanUpdate,
      updatedAt: new Date().toISOString(),
    };
    db[collectionName][index] = updated;
    writeDb(db);
    return new Model(updated);
  };

  Model.countDocuments = async function (query = {}) {
    const db = readDb();
    const list = db[collectionName] || [];
    return list.filter((item) => matches(item, query)).length;
  };

  return Model;
}

function getModelProxy(collectionName, mongooseModel) {
  const fallbackModel = createFallbackModel(collectionName);

  // On Vercel with MONGODB_URI set, NEVER silently fall back to ephemeral /tmp/db.json.
  // Locally without MongoDB connection, fall back to persistent backend/data/db.json.
  const isFallback = () => {
    if (process.env.VERCEL && process.env.MONGODB_URI) {
      return false;
    }
    return !process.env.MONGODB_URI || mongoose.connection.readyState !== 1;
  };

  return new Proxy(mongooseModel, {
    construct(target, args, newTarget) {
      if (isFallback()) {
        return Reflect.construct(fallbackModel, args, fallbackModel);
      }
      return Reflect.construct(target, args, newTarget);
    },
    get(target, prop, receiver) {
      if (isFallback()) {
        return Reflect.get(fallbackModel, prop, fallbackModel);
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

module.exports = {
  getModelProxy,
};
