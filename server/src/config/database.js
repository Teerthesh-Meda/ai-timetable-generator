import mongoose from "mongoose";

const connectDB = async () => {
    const uri = process.env.MONGODB_URI?.trim() || "mongodb://127.0.0.1:27017/ai_college_timetable";

    try {
        const connection = await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

        console.log(
            `MongoDB connected: ${connection.connection.host}`
        );
    } catch (error) {
        console.error("MongoDB connection failed:", error.message);
        console.error("Start MongoDB and set MONGODB_URI in server/.env if using a non-default connection.");
        process.exit(1);
    }
};

export default connectDB;

