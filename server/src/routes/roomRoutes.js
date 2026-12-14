import express from "express";
import { requireAcademicYear } from "../middleware/academicYear.js";

import {
    getRooms,
    getRoomById,
    createRoom,
    updateRoom,
    deleteRoom,
} from "../controllers/roomController.js";

const router = express.Router();

router.get("/", requireAcademicYear(), getRooms);
router.get("/:id", requireAcademicYear(), getRoomById);
router.post("/", requireAcademicYear({ write: true }), createRoom);
router.put("/:id", requireAcademicYear({ write: true }), updateRoom);
router.delete("/:id", requireAcademicYear({ write: true }), deleteRoom);

export default router;
