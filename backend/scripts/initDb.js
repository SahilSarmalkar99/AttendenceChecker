import 'dotenv/config';import {connectDB} from '../src/config/db.js';await connectDB();console.log('Turso schema initialized.');process.exit(0);
