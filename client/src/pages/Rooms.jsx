import { useCallback, useEffect, useState } from "react";
import {
    Plus,
    Search,
    Pencil,
    Trash2,
    DoorOpen,
    FlaskConical,
    X,
    LoaderCircle,
} from "lucide-react";
import api from "../services/api";
import "./Rooms.css";

const initialForm = {
    roomNumber: "",
    roomName: "",
    roomType: "Classroom",
    capacity: "",
    capacityKnown: false,
    department: "",
};

export default function Rooms() {
    const [rooms, setRooms] = useState([]);
    const [form, setForm] = useState(initialForm);
    const [editingId, setEditingId] = useState(null);
    const [showForm, setShowForm] = useState(false);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const loadRooms = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const response = await api.get("/rooms");
            setRooms(response.data.data || []);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Unable to load rooms. Check your backend connection."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadRooms();
    }, [loadRooms]);

    const updateField = (event) => {
        const { name, value, type, checked } = event.target;

        setForm((previous) => ({
            ...previous,
            [name]: type === "checkbox" ? checked : value,
        }));
    };

    const resetForm = () => {
        setForm(initialForm);
        setEditingId(null);
        setShowForm(false);
    };

    const openAddForm = () => {
        setForm(initialForm);
        setEditingId(null);
        setError("");
        setSuccess("");
        setShowForm(true);
    };

    const openEdit = (room) => {
        setForm({
            roomNumber: room.roomNumber || "",
            roomName: room.roomName || "",
            roomType: room.roomType || "Classroom",
            capacity: room.capacity == null || (Number(room.capacity) <= 1 && room.capacityKnown !== true) ? "" : String(room.capacity),
            capacityKnown: room.capacity != null && (Number(room.capacity) > 1 || room.capacityKnown === true),
            department: room.department || "",
        });

        setEditingId(room._id);
        setShowForm(true);
        setError("");
        setSuccess("");
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        setSuccess("");

        if (
            !form.roomNumber.trim() ||
            !form.roomName.trim() ||
            (form.capacity !== "" && (!Number.isInteger(Number(form.capacity)) || Number(form.capacity) < 1)) ||
            (form.roomType !== "Classroom" && form.capacityKnown && form.capacity === "")
        ) {
            setError("Please complete all required fields correctly.");
            setSaving(false);
            return;
        }

        const formValues = Object.fromEntries(Object.entries(form).filter(([key]) => key !== "capacityKnown"));
        const payload = {
            ...formValues,
            roomNumber: form.roomNumber.trim().toUpperCase(),
            roomName: form.roomName.trim(),
            roomType: form.roomType,
            capacity: form.roomType === "Classroom" ? form.capacity === "" ? null : Number(form.capacity) : form.capacityKnown && form.capacity !== "" ? Number(form.capacity) : null,
            department: form.department.trim() || null,
        };

        try {
            if (editingId) {
                await api.put(`/rooms/${editingId}`, payload);
                setSuccess("Room updated successfully.");
            } else {
                await api.post("/rooms", payload);
                setSuccess("Room created successfully.");
            }

            resetForm();
            await loadRooms();
        } catch (err) {
            setError(
                err.response?.data?.error ||
                err.response?.data?.message ||
                "Unable to save room."
            );
        } finally {
            setSaving(false);
        }
    };

    const deleteRoom = async (room) => {
        const confirmed = window.confirm(
            `Delete room ${room.roomNumber} — ${room.roomName}?`
        );

        if (!confirmed) return;

        setError("");
        setSuccess("");

        try {
            await api.delete(`/rooms/${room._id}`);
            setSuccess("Room deleted successfully.");

            if (editingId === room._id) {
                resetForm();
            }

            await loadRooms();
        } catch (err) {
            setError(
                err.response?.data?.error ||
                err.response?.data?.message ||
                "Unable to delete room."
            );
        }
    };

    const filteredRooms = rooms.filter((room) => {
        const text = [
            room.roomNumber,
            room.roomName,
            room.roomType,
            room.department,
            room.capacity,
        ]
            .join(" ")
            .toLowerCase();

        return text.includes(search.toLowerCase());
    });

    const laboratoryCount = rooms.filter(
        (room) => room.roomType === "Laboratory"
    ).length;

    return (
        <div className="rooms-page">
            <div className="rooms-heading">
                <div>
                    <span className="rooms-eyebrow">ACADEMIC MANAGEMENT</span>
                    <h1>Rooms & Facilities</h1>
                    <p>Manage classrooms, laboratories, and seminar halls.</p>
                </div>

                <button className="rooms-primary-btn" onClick={openAddForm}>
                    <Plus size={18} />
                    Add Room
                </button>
            </div>

            {error && (
                <div className="rooms-alert rooms-alert-error" role="alert">
                    <span>{error}</span>
                    <button onClick={() => setError("")} aria-label="Dismiss error">
                        <X size={16} />
                    </button>
                </div>
            )}

            {success && (
                <div className="rooms-alert rooms-alert-success" role="status">
                    <span>{success}</span>
                    <button
                        onClick={() => setSuccess("")}
                        aria-label="Dismiss message"
                    >
                        <X size={16} />
                    </button>
                </div>
            )}

            <div className="rooms-summary">
                <div className="rooms-summary-card">
                    <span className="rooms-summary-icon">
                        <DoorOpen size={22} />
                    </span>
                    <div>
                        <span>Total Rooms</span>
                        <strong>{rooms.length}</strong>
                    </div>
                </div>

                <div className="rooms-summary-card">
                    <span className="rooms-summary-icon rooms-lab-icon">
                        <FlaskConical size={22} />
                    </span>
                    <div>
                        <span>Laboratories</span>
                        <strong>{laboratoryCount}</strong>
                    </div>
                </div>
            </div>

            <div className="rooms-table-card">
                <div className="rooms-table-toolbar">
                    <div>
                        <h2>Room Directory</h2>
                        <p>{filteredRooms.length} rooms found</p>
                    </div>

                    <label className="rooms-search">
                        <Search size={18} />
                        <input
                            type="search"
                            placeholder="Search rooms..."
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            aria-label="Search rooms"
                        />
                    </label>
                </div>

                {loading ? (
                    <div className="rooms-loading">
                        <LoaderCircle className="rooms-spinner" size={24} />
                        Loading rooms...
                    </div>
                ) : filteredRooms.length === 0 ? (
                    <div className="rooms-empty">
                        <DoorOpen size={38} />
                        <h3>{search ? "No matching rooms" : "No rooms yet"}</h3>
                        <p>
                            {search
                                ? "Try another search term."
                                : "Add your first room or facility to get started."}
                        </p>

                        {!search && (
                            <button
                                className="rooms-primary-btn"
                                onClick={openAddForm}
                            >
                                <Plus size={18} />
                                Add First Room
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="rooms-table-wrapper">
                        <table className="rooms-table">
                            <thead>
                                <tr>
                                    <th>Room</th>
                                    <th>Room Name</th>
                                    <th>Type</th>
                                    <th>Capacity</th>
                                    <th>Department</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>

                            <tbody>
                                {filteredRooms.map((room) => (
                                    <tr key={room._id}>
                                        <td>
                                            <strong className="rooms-name">
                                                {room.roomNumber}
                                            </strong>
                                        </td>
                                        <td>{room.roomName}</td>
                                        <td>
                                            <span className="rooms-type-badge">
                                                {room.roomType}
                                            </span>
                                        </td>
                                        <td>{room.capacity != null && (Number(room.capacity) > 1 || room.capacityKnown === true) ? room.capacity : "Unknown"}</td>
                                        <td>{room.department || "Shared / unspecified"}</td>
                                        <td>
                                            <div className="rooms-row-actions">
                                                <button
                                                    type="button"
                                                    className="rooms-icon-btn"
                                                    onClick={() => openEdit(room)}
                                                    title="Edit room"
                                                    aria-label={`Edit ${room.roomNumber}`}
                                                >
                                                    <Pencil size={16} />
                                                </button>

                                                <button
                                                    type="button"
                                                    className="rooms-icon-btn rooms-delete-btn"
                                                    onClick={() => deleteRoom(room)}
                                                    title="Delete room"
                                                    aria-label={`Delete ${room.roomNumber}`}
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {!loading && filteredRooms.length > 0 && (
                    <div className="rooms-table-footer">
                        Showing {filteredRooms.length} of {rooms.length} rooms
                    </div>
                )}
            </div>

            {showForm && (
                <div
                    className="rooms-modal-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) resetForm();
                    }}
                >
                    <section
                        className="rooms-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="rooms-modal-title"
                    >
                        <div className="rooms-modal-heading">
                            <div>
                                <span className="rooms-eyebrow">ROOM DETAILS</span>
                                <h2 id="rooms-modal-title">
                                    {editingId ? "Edit Room" : "Add New Room"}
                                </h2>
                            </div>

                            <button
                                type="button"
                                className="rooms-icon-btn"
                                onClick={resetForm}
                                aria-label="Close form"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit}>
                            <div className="rooms-form-grid">
                                <label>
                                    Room Number *
                                    <input
                                        name="roomNumber"
                                        value={form.roomNumber}
                                        onChange={updateField}
                                        placeholder="e.g. R101"
                                        maxLength={30}
                                        required
                                    />
                                </label>

                                <label>
                                    Room Name *
                                    <input
                                        name="roomName"
                                        value={form.roomName}
                                        onChange={updateField}
                                        placeholder="e.g. Computer Lab 1"
                                        maxLength={100}
                                        required
                                    />
                                </label>

                                <label>
                                    Room Type *
                                    <select
                                        name="roomType"
                                        value={form.roomType}
                                        onChange={(event) => setForm((current) => ({ ...current, roomType: event.target.value, capacityKnown: event.target.value === "Classroom" ? current.capacityKnown : current.capacity !== "" }))}
                                        required
                                    >
                                        <option value="Classroom">Classroom</option>
                                        <option value="Laboratory">Laboratory</option>
                                        <option value="Seminar Hall">Seminar Hall</option>
                                    </select>
                                </label>

                                {form.roomType === "Classroom" ? <label>Capacity (optional)<input type="number" name="capacity" min="1" step="1" value={form.capacity} onChange={updateField} placeholder="Optional" /></label> : <>
                                    <label>Is maximum student capacity known?
                                        <select value={String(form.capacityKnown)} onChange={(event) => setForm((current) => ({ ...current, capacityKnown: event.target.value === "true", capacity: event.target.value === "true" ? current.capacity : "" }))}><option value="false">No</option><option value="true">Yes</option></select>
                                    </label>
                                    {form.capacityKnown && <label>Maximum student capacity *<input type="number" name="capacity" min="1" step="1" required value={form.capacity} onChange={updateField} placeholder="Enter verified capacity" /></label>}
                                </>}

                                <label>Department (optional)<input name="department" value={form.department} onChange={updateField} placeholder="Leave blank for shared room" maxLength={100} /></label>
                            </div>

                            <div className="rooms-modal-actions">
                                <button
                                    type="button"
                                    className="rooms-secondary-btn"
                                    onClick={resetForm}
                                    disabled={saving}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="rooms-primary-btn"
                                    disabled={saving}
                                >
                                    {saving && (
                                        <LoaderCircle
                                            className="rooms-spinner"
                                            size={17}
                                        />
                                    )}
                                    {editingId ? "Save Changes" : "Save Room"}
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </div>
    );
}
