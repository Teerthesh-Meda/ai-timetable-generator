import mongoose from "mongoose";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import Teacher from "../models/Teacher.js";
import Class from "../models/Class.js";
import Subject from "../models/Subject.js";
import Room from "../models/Room.js";
import AcademicYear from "../models/AcademicYear.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataFolder = path.resolve(__dirname, "../../../semester-III-data");

function readJSON(filename) {
    const filePath = path.join(dataFolder, filename);
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

async function importRecords(Model, records, key, academicYearId) {
    for (const record of records) {
        const filter = { [key]: record[key], academicYearId };
        const safeRecord = { ...Object.fromEntries(Object.entries(record).filter(([field]) => !field.startsWith("_"))), academicYearId };

        await Model.updateOne(
            filter,
            { $set: safeRecord },
            { upsert: true, runValidators: true }
        );
    }

    console.log(`${Model.modelName}: ${records.length} records imported.`);
}

async function seedSemesterIII() {
    try {
        if (!process.env.MONGODB_URI) {
            throw new Error("MONGODB_URI is missing from your server/.env file.");
        }

        await mongoose.connect(process.env.MONGODB_URI);
        console.log("MongoDB connected.");

        const teachers = readJSON("teachers.semesterIII.json");
        const classes = readJSON("classes.semesterIII.json");
        const subjects = readJSON("subjects.semesterIII.json");
        const rooms = readJSON("rooms.semesterIII.json");
        const academicYear = classes[0]?.academicYear;
        if (!academicYear) throw new Error("Semester III source data is missing academicYear.");
        let yearRecord = await AcademicYear.findOne({ year: academicYear.replace("–", "-") });
        if (!yearRecord) yearRecord = await AcademicYear.create({ year: academicYear.replace("–", "-"), name: academicYear, status: "active", departments: [...new Set(classes.map((item) => item.department))], semesters: [3], configuration: { workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], periodsPerDay: 7, periodDurationMinutes: 55, startTime: "09:00", periodTimes: [{startTime:"09:00",endTime:"09:55"},{startTime:"09:55",endTime:"10:50"},{startTime:"11:05",endTime:"12:00"},{startTime:"12:00",endTime:"12:55"},{startTime:"13:45",endTime:"14:40"},{startTime:"14:40",endTime:"15:35"},{startTime:"15:35",endTime:"16:30"}], breaks: [{startTime:"10:50",endTime:"11:05"},{startTime:"12:55",endTime:"13:45"}] } });
        const semesterIIIConfig = { workingDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], periodsPerDay: 7, periodDurationMinutes: 55, startTime: "09:00", periodTimes: [{startTime:"09:00",endTime:"09:55"},{startTime:"09:55",endTime:"10:50"},{startTime:"11:05",endTime:"12:00"},{startTime:"12:00",endTime:"12:55"},{startTime:"13:45",endTime:"14:40"},{startTime:"14:40",endTime:"15:35"},{startTime:"15:35",endTime:"16:30"}], breaks: [{startTime:"10:50",endTime:"11:05"},{startTime:"12:55",endTime:"13:45"}] };
        yearRecord.departments = [...new Set([...(yearRecord.departments || []), ...classes.map((item) => item.department)])];
        yearRecord.semesters = [...new Set([...(yearRecord.semesters || []), 3])];
        if (!yearRecord.configuration?.periodTimes?.length) yearRecord.configuration = semesterIIIConfig;
        await yearRecord.save();

        await importRecords(Teacher, teachers, "teacherId", yearRecord._id);

        for (const record of classes) {
            await Class.updateOne(
            {
                    department: record.department,
                    semester: record.semester,
                    section: record.section,
                    academicYear: record.academicYear,
                    academicYearId: yearRecord._id,
                },
                { $set: { ...Object.fromEntries(Object.entries(record).filter(([field]) => !field.startsWith("_"))), academicYearId: yearRecord._id } },
                { upsert: true, runValidators: true }
            );
        }
        console.log(`Classes: ${classes.length} records imported.`);

        await importRecords(Subject, subjects, "subjectCode", yearRecord._id);
        await importRecords(Room, rooms, "roomNumber", yearRecord._id);

        console.log("\nSemester III data imported successfully!");

    } catch (error) {
        console.error("Import failed:", error.message);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

seedSemesterIII();
