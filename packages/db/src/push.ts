import { sqlite } from './client';
import { DDL } from './schema';

sqlite.exec(DDL);
console.log(`schema applied to ${process.env.DB_FILE ?? './storage/animora.db'}`);
