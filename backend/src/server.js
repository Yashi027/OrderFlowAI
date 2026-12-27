import 'dotenv/config';
import app from './app.js';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from './models/User.js';
const port = process.env.PORT || 4000;
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    console.error('JWT_SECRET must be set to at least 32 characters');
    process.exit(1)
}

await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/orderflowai');

console.log('MongoDB connected');

if (process.env.BOOTSTRAP_ADMIN_EMAIL && process.env.BOOTSTRAP_ADMIN_PASSWORD) {
    const email = process.env.BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    const existing = await User.findOne({ email });
    if (!existing) {
        const passwordHash = await bcrypt.hash(process.env.BOOTSTRAP_ADMIN_PASSWORD, 12);
        await User.create({ name: process.env.BOOTSTRAP_ADMIN_NAME || 'Workspace Admin', email, passwordHash, role: 'admin' });
        console.log('Bootstrap admin created. Change the password after first login.')
    }
}
app.listen(port, () => console.log(`OrderFlow API listening on ${port}`));
