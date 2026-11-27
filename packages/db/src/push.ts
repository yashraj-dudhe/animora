import { sqlite } from './client.js';
import { DDL } from './schema.js';

sqlite.exec(DDL);
console.log(`schema applied to ${process.env.DB_FILE ?? './storage/animora.db'}`);
