import mongoose from "mongoose";
import dotenv from "dotenv";
import Room from "../models/Room.js";

dotenv.config();

/** Idempotently removes obsolete room availability/status fields without deleting rooms or timetable entries. */
async function removeRoomAdminFields() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required.");
  await mongoose.connect(process.env.MONGODB_URI);
  // Use the native collection because strict Mongoose schemas intentionally no longer know these fields.
  const result = await Room.collection.updateMany(
    { $or: [
      { availableDays: { $exists: true } },
      { availableSlots: { $exists: true } },
      { isActive: { $exists: true } },
    ] },
    { $unset: { availableDays: "", availableSlots: "", isActive: "" } },
  );
  console.log(`Room records inspected for obsolete fields; documents updated: ${result.modifiedCount}. No room or timetable documents were deleted.`);
}

removeRoomAdminFields()
  .catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(async () => { await mongoose.disconnect(); });
