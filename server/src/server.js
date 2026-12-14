import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import path from "node:path";
import { fileURLToPath } from "node:url";
import connectDB from "./config/database.js";
import teacherRoutes from "./routes/teacherRoutes.js";
import subjectRoutes from "./routes/subjectRoutes.js";
import classRoutes from "./routes/classRoutes.js";
import roomRoutes from "./routes/roomRoutes.js";
import timetableRoutes from "./routes/timetableRoutes.js";
import academicRoutes from "./routes/academicRoutes.js";
import dataRoutes from "./routes/dataRoutes.js";
import academicYearRoutes from "./routes/academicYearRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import searchRoutes from "./routes/searchRoutes.js";

const serverDirectory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(serverDirectory, "../.env") });

const app = express();

app.use(
    cors({
        origin: process.env.CLIENT_URL || "http://localhost:5173",
    })
);

app.use(express.json({ limit: "1mb" }));
app.use("/api/teachers", teacherRoutes);
app.use("/api/subjects", subjectRoutes);
app.use("/api/classes", classRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/timetables", timetableRoutes);
app.use("/api/academic", academicRoutes);
app.use("/api/data", dataRoutes);
app.use("/api/academic-years", academicYearRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/search", searchRoutes);

app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "AI College Timetable API is running",
    });
});

app.get("/api/health/db", (req, res) => {
    const isConnected = mongoose.connection.readyState === 1;

    res.status(isConnected ? 200 : 503).json({
        success: isConnected,
        database: isConnected ? "connected" : "disconnected",
    });
});

app.use((req, res) => res.status(404).json({ success: false, message: "API route not found." }));
app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
    return res.status(status).json({ success: false, message: status === 500 ? "Unexpected server error." : error.message });
});

const startServer = async () => {
    await connectDB();

    const PORT = process.env.PORT || 5000;

    app.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });
};

startServer();
