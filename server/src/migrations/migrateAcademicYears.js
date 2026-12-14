import mongoose from "mongoose";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import AcademicYear from "../models/AcademicYear.js";
import Teacher from "../models/Teacher.js";
import Subject from "../models/Subject.js";
import Class from "../models/Class.js";
import Room from "../models/Room.js";

dotenv.config();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../semester-III-data");
const load = (name) => JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));

async function migrate() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required.");
  await mongoose.connect(process.env.MONGODB_URI);
  const [teachers, subjects, classes, rooms] = ["teachers", "subjects", "classes", "rooms"].map((name) => load(`${name}.semesterIII.json`));
  const year = classes[0]?.academicYear?.replace("–", "-");
  let yearDoc = await AcademicYear.findOne({ year });
  if (!yearDoc) yearDoc = await AcademicYear.create({ year, name: year.replace("-", "–"), status: "draft", departments: [...new Set(classes.map((item) => item.department))], semesters: [3] });
  if (!await AcademicYear.exists({ status: "active", _id: { $ne: yearDoc._id } }) && yearDoc.status === "draft") { yearDoc.status = "active"; await yearDoc.save(); }
  const sets = [
    [Teacher, "teacherId", teachers], [Subject, "subjectCode", subjects], [Room, "roomNumber", rooms],
    [Class, "section", classes],
  ];
  for (const [Model, key, records] of sets) {
    let linked = 0;
    for (const record of records) {
      const identity = Model === Class ? { department: record.department, semester: record.semester, section: record.section, academicYear: record.academicYear } : { [key]: record[key] };
      const result = await Model.updateOne({ ...identity, $or: [{ academicYearId: null }, { academicYearId: { $exists: false } }] }, { $set: { academicYearId: yearDoc._id } }, { runValidators: true });
      linked += result.modifiedCount;
    }
    console.log(`${Model.modelName}: linked ${linked} existing Semester III record(s).`);
  }
  for (const [Model, legacyIndex, compoundKey, name] of [
    [Teacher, "teacherId_1", { academicYearId: 1, teacherId: 1 }, "teacher_year_identity_unique"],
    [Subject, "subjectCode_1", { academicYearId: 1, subjectCode: 1 }, "subject_year_identity_unique"],
    [Room, "roomNumber_1", { academicYearId: 1, roomNumber: 1 }, "room_year_identity_unique"],
  ]) {
    const indexes = await Model.collection.indexes();
    if (indexes.some((item) => item.name === legacyIndex && item.unique)) await Model.collection.dropIndex(legacyIndex);
    if (!(await Model.collection.indexes()).some((item) => item.name === name)) await Model.collection.createIndex(compoundKey, { unique: true, name });
  }
  console.log(`Academic year migration complete for ${year}; legacy records without a verified year remain unassigned.`);
}

migrate().catch((error) => { console.error("Academic year migration failed:", error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
