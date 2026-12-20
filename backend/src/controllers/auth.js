import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { audit } from "../services/audit.js";
export async function login(req, res, next) {
  try {
    const email = String(req.body.email || "")
        .trim()
        .toLowerCase(),
      password = String(req.body.password || "");
    const user = await User.findOne({ email }).select("+passwordHash");
    if (
      !user ||
      !user.active ||
      !(await bcrypt.compare(password, user.passwordHash))
    )
      return res.status(401).json({ message: "Invalid email or password" });
    const token = jwt.sign({ sub: user._id }, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || "8h",
    });
    req.user = user;
    await audit(req, "auth.login", "user", user._id);
    res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (e) {
    next(e);
  }
}
export async function me(req, res) {
  res.json({
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
    },
  });
}
export async function createUser(req, res, next) {
  try {
    const { name, email, password, role = "operator" } = req.body;
    if (!name || !email || !password || password.length < 12)
      return res
        .status(400)
        .json({
          message: "Name, email and password (12+ characters) are required",
        });
    if (!["admin", "reviewer", "operator"].includes(role))
      return res.status(400).json({ message: "Invalid role" });
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email, passwordHash, role });
    await audit(req, "user.created", "user", user._id, { role });
    res
      .status(201)
      .json({
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
      });
  } catch (e) {
    if (e.code === 11000)
      return res.status(409).json({ message: "Email already exists" });
    next(e);
  }
}

export async function listUsers(req, res, next) {
  try {
    const users = await User.find()
      .select("name email role active createdAt")
      .sort({ createdAt: -1 })
      .lean();
    res.json({ users });
  } catch (e) {
    next(e);
  }
}
export async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || newPassword.length < 12)
      return res
        .status(400)
        .json({
          message:
            "Current password and a new password of at least 12 characters are required",
        });
    const user = await User.findById(req.user._id).select("+passwordHash");
    if (!(await bcrypt.compare(currentPassword, user.passwordHash)))
      return res.status(400).json({ message: "Current password is incorrect" });
    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await user.save();
    await audit(req, "auth.password_changed", "user", user._id);
    res.json({ message: "Password changed. Sign in again on other devices." });
  } catch (e) {
    next(e);
  }
}
