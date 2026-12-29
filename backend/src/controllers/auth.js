import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { audit } from '../services/audit.js';

const ROLES = ['admin', 'reviewer', 'operator'];
const validPassword = (p) => typeof p === 'string' && p.length >= 12;
const publicUser = (u) => ({ id: u._id, name: u.name, email: u.email, role: u.role });
const signToken = (user) =>
  jwt.sign({ sub: user._id, ver: user.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '8h' });

export async function login(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    req.user = user;
    await audit(req, 'auth.login', 'user', user._id);
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (e) { next(e); }
}

export async function me(req, res) {
  res.json({ user: publicUser(req.user) });
}

export async function createUser(req, res, next) {
  try {
    const { name, email, password, role = 'operator' } = req.body;
    if (!name || !email || !validPassword(password)) return res.status(400).json({ message: 'Name, email and password (12+ characters) are required' });
    if (!ROLES.includes(role)) return res.status(400).json({ message: 'Invalid role' });
    const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12), role });
    await audit(req, 'user.created', 'user', user._id, { role });
    res.status(201).json({ user: publicUser(user) });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ message: 'Email already exists' });
    next(e);
  }
}

export async function listUsers(req, res, next) {
  try {
    const users = await User.find().select('name email role active createdAt').sort({ createdAt: -1 }).lean();
    res.json({ users });
  } catch (e) { next(e); }
}

export async function updateUser(req, res, next) {
  try {
    const { role, active, password } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (String(user._id) === String(req.user._id)) return res.status(409).json({ message: 'You cannot change your own role or status here' });
    if (role !== undefined && !ROLES.includes(role)) return res.status(400).json({ message: 'Invalid role' });
    if (password !== undefined && !validPassword(password)) return res.status(400).json({ message: 'Password must be at least 12 characters' });
    if (role !== undefined) user.role = role;
    if (typeof active === 'boolean') user.active = active;
    if (password !== undefined) {
      user.passwordHash = await bcrypt.hash(password, 12);
      user.tokenVersion += 1;
    }
    await user.save();
    await audit(req, 'user.updated', 'user', user._id, { role: user.role, active: user.active, passwordReset: password !== undefined });
    res.json({ user: { ...publicUser(user), active: user.active } });
  } catch (e) { next(e); }
}

export async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    if (typeof currentPassword !== 'string' || !validPassword(newPassword)) {
      return res.status(400).json({ message: 'Current password and a new password of at least 12 characters are required' });
    }
    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) return res.status(400).json({ message: 'Current password is incorrect' });
    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.tokenVersion += 1;
    await user.save();
    await audit(req, 'auth.password_changed', 'user', user._id);
    res.json({ message: 'Password changed. Other sessions have been signed out.', token: signToken(user) });
  } catch (e) { next(e); }
}
