import { useCallback, useEffect, useState } from "react";
import {
    Plus,
    Search,
    Pencil,
    Trash2,
    Users,
    GraduationCap,
    X,
    LoaderCircle,
} from "lucide-react";
import api from "../services/api";
import "./Classes.css";

const initialForm = {
    className: "",
    department: "",
    semester: "1",
    section: "A",
    academicYear: "",
    studentStrength: "",
    studentStrengthRequired: false,
    hasBatches: false,
    batchCount: "",
    batches: [],
    allStudentsAllocatedToBatches: false,
    preferredRoom: "",
    classTeacher: "",
};

export default function Classes() {
    const [classes, setClasses] = useState([]);
    const [teachers, setTeachers] = useState([]);
    const [yearSetup, setYearSetup] = useState(null);
    const [form, setForm] = useState(initialForm);
    const [editingId, setEditingId] = useState(null);
    const [showForm, setShowForm] = useState(false);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const loadData = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const yearId = localStorage.getItem("academicYearId");
            const [classResponse, teacherResponse, yearResponse] = await Promise.all([
                api.get("/classes"),
                api.get("/teachers"),
                api.get(`/academic-years/${yearId}`),
            ]);

            setClasses(classResponse.data.data || []);
            setTeachers(teacherResponse.data.data || []);
            setYearSetup(yearResponse.data.data);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Unable to load classes. Check your backend connection."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const updateField = (event) => {
        const { name, value } = event.target;

        setForm((previous) => ({
            ...previous,
            [name]: value,
        }));
    };

    const resetForm = () => {
        setForm(initialForm);
        setEditingId(null);
        setShowForm(false);
    };

    const openEdit = (item) => {
        setForm({
            className: item.className || "",
            department: item.department || "",
            semester: String(item.semester ?? 1),
            section: item.section || "A",
            academicYear: item.academicYear || yearSetup?.year || "",
            studentStrength: item.studentStrength == null || (Number(item.studentStrength) <= 1 && item.studentStrengthRequired !== true) ? "" : String(item.studentStrength),
            studentStrengthRequired: item.studentStrength != null && (Number(item.studentStrength) > 1 || item.studentStrengthRequired === true),
            hasBatches: Boolean(item.hasBatches || item.batches?.length),
            batchCount: item.batches?.length ? String(item.batches.length) : "",
            batches: item.batches?.map((batch) => ({ name: batch.name, studentCount: batch.studentCount == null ? "" : String(batch.studentCount) })) || [],
            allStudentsAllocatedToBatches: Boolean(item.allStudentsAllocatedToBatches),
            preferredRoom: item.preferredRoom || "",
            classTeacher:
                typeof item.classTeacher === "object"
                    ? item.classTeacher?._id || ""
                    : item.classTeacher || "",
        });

        setEditingId(item._id);
        setShowForm(true);
        setError("");
        setSuccess("");
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        setSuccess("");

        const formValues = Object.fromEntries(Object.entries(form).filter(([key]) => key !== "batchCount"));
        const payload = {
            ...formValues,
            className: form.className.trim(),
            department: form.department.trim(),
            semester: Number(form.semester),
            section: form.section.trim().toUpperCase(),
            academicYear: form.academicYear.trim(),
            studentStrengthRequired: Boolean(form.studentStrengthRequired),
            studentStrength: form.studentStrengthRequired && form.studentStrength !== "" ? Number(form.studentStrength) : null,
            hasBatches: Boolean(form.hasBatches),
            batches: form.hasBatches ? form.batches.map((batch) => ({ name: batch.name.trim(), studentCount: batch.studentCount === "" ? null : Number(batch.studentCount) })) : [],
            preferredRoom: form.preferredRoom.trim() || null,
            classTeacher: form.classTeacher || null,
        };

        try {
            if (editingId) {
                const response = await api.put(`/classes/${editingId}`, payload);
                setSuccess(response.data.warnings?.join(" ") || "Class updated successfully.");
            } else {
                const response = await api.post("/classes", payload);
                setSuccess(response.data.warnings?.join(" ") || "Class created successfully.");
            }

            resetForm();
            await loadData();
        } catch (err) {
            setError(
                err.response?.data?.error ||
                err.response?.data?.message ||
                "Unable to save class."
            );
        } finally {
            setSaving(false);
        }
    };

    const deleteClass = async (item) => {
        const confirmed = window.confirm(
            `Delete ${item.className} Semester ${item.semester}, Section ${item.section}?`
        );

        if (!confirmed) return;

        setError("");
        setSuccess("");

        try {
            await api.delete(`/classes/${item._id}`);
            setSuccess("Class deleted successfully.");
            await loadData();
        } catch (err) {
            setError(
                err.response?.data?.error ||
                err.response?.data?.message ||
                "Unable to delete class."
            );
        }
    };

    const filteredClasses = classes.filter((item) => {
        const text = [
            item.className,
            item.department,
            item.semester,
            item.section,
            item.academicYear,
        ]
            .join(" ")
            .toLowerCase();

        return text.includes(search.toLowerCase());
    });

    return (
        <div className="classes-page">
            <div className="classes-heading">
                <div>
                    <span className="classes-eyebrow">ACADEMIC MANAGEMENT</span>
                    <h1>Classes & Sections</h1>
                    <p>Manage classes, sections, student strength and class teachers.</p>
                </div>

                <button
                    className="classes-primary-btn"
                    onClick={() => {
                        resetForm();
                        setShowForm(true);
                        setError("");
                        setSuccess("");
                    }}
                >
                    <Plus size={18} />
                    Add Class
                </button>
            </div>

            {error && (
                <div className="classes-alert classes-alert-error">
                    {error}
                    <button onClick={() => setError("")} aria-label="Dismiss error">
                        <X size={16} />
                    </button>
                </div>
            )}

            {success && (
                <div className="classes-alert classes-alert-success">
                    {success}
                    <button onClick={() => setSuccess("")} aria-label="Dismiss message">
                        <X size={16} />
                    </button>
                </div>
            )}

            <div className="classes-summary">
                <div className="classes-summary-card">
                    <span className="classes-summary-icon">
                        <GraduationCap size={22} />
                    </span>
                    <div>
                        <span>Total Classes</span>
                        <strong>{classes.length}</strong>
                    </div>
                </div>

                <div className="classes-summary-card">
                    <span className="classes-summary-icon classes-students-icon">
                        <Users size={22} />
                    </span>
                    <div>
                        <span>Total Students</span>
                        <strong>
                            {classes.reduce(
                                (total, item) => total + (item.studentStrength != null && (Number(item.studentStrength) > 1 || item.studentStrengthRequired === true) ? Number(item.studentStrength) : 0),
                                0
                            )}
                        </strong>
                    </div>
                </div>

                <div className="classes-summary-card">
                    <span className="classes-summary-icon classes-sections-icon">
                        <GraduationCap size={22} />
                    </span>
                    <div>
                        <span>Sections</span>
                        <strong>
                            {new Set(
                                classes.map(
                                    (item) =>
                                        `${item.department}-${item.semester}-${item.section}-${item.academicYear}`
                                )
                            ).size}
                        </strong>
                    </div>
                </div>
            </div>

            <div className="classes-table-card">
                <div className="classes-table-toolbar">
                    <div>
                        <h2>Class Directory</h2>
                        <p>{filteredClasses.length} classes found</p>
                    </div>

                    <label className="classes-search">
                        <Search size={18} />
                        <input
                            type="search"
                            placeholder="Search classes..."
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                        />
                    </label>
                </div>

                {loading ? (
                    <div className="classes-loading">
                        <LoaderCircle className="classes-spinner" size={24} />
                        Loading classes...
                    </div>
                ) : filteredClasses.length === 0 ? (
                    <div className="classes-empty">
                        <GraduationCap size={38} />
                        <h3>{search ? "No matching classes" : "No classes yet"}</h3>
                        <p>
                            {search
                                ? "Try another search term."
                                : "Add your first class or section to get started."}
                        </p>

                        {!search && (
                            <button
                                className="classes-primary-btn"
                                onClick={() => setShowForm(true)}
                            >
                                <Plus size={18} />
                                Add First Class
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="classes-table-wrapper">
                        <table className="classes-table">
                            <thead>
                                <tr>
                                    <th>Class</th>
                                    <th>Department</th>
                                    <th>Semester</th>
                                    <th>Section</th>
                                    <th>Academic Year</th>
                                    <th>Students</th>
                                    <th>Class Teacher</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>

                            <tbody>
                                {filteredClasses.map((item) => (
                                    <tr key={item._id}>
                                        <td>
                                            <strong className="classes-name">{item.className}</strong>
                                        </td>
                                        <td>{item.department}</td>
                                        <td>
                                            <span className="classes-badge">
                                                Semester {item.semester}
                                            </span>
                                        </td>
                                        <td>
                                            <span className="classes-section-badge">
                                                {item.section}
                                            </span>
                                        </td>
                                        <td>{item.academicYear}</td>
                                        <td>
                                            <span className="classes-student-count">
                                                <Users size={14} />
                                                {item.studentStrength != null && (Number(item.studentStrength) > 1 || item.studentStrengthRequired === true) ? item.studentStrength : "Unknown"}
                                            </span>
                                        </td>
                                        <td>
                                            {typeof item.classTeacher === "object"
                                                ? item.classTeacher?.name || "Not assigned"
                                                : teachers.find(
                                                    (teacher) => teacher._id === item.classTeacher
                                                )?.name || "Not assigned"}
                                        </td>
                                        <td>
                                            <div className="classes-row-actions">
                                                <button
                                                    className="classes-icon-btn"
                                                    onClick={() => openEdit(item)}
                                                    title="Edit class"
                                                    aria-label={`Edit ${item.className}`}
                                                >
                                                    <Pencil size={16} />
                                                </button>

                                                <button
                                                    className="classes-icon-btn classes-delete-btn"
                                                    onClick={() => deleteClass(item)}
                                                    title="Delete class"
                                                    aria-label={`Delete ${item.className}`}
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
            </div>

            {showForm && (
                <div
                    className="classes-modal-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) resetForm();
                    }}
                >
                    <section
                        className="classes-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="classes-modal-title"
                    >
                        <div className="classes-modal-heading">
                            <div>
                                <span className="classes-eyebrow">CLASS DETAILS</span>
                                <h2 id="classes-modal-title">
                                    {editingId ? "Edit Class" : "Add New Class"}
                                </h2>
                            </div>

                            <button
                                className="classes-icon-btn"
                                onClick={resetForm}
                                aria-label="Close form"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit}>
                            <div className="classes-form-grid">
                                <label>
                                    Class Name *
                                    <input
                                        name="className"
                                        value={form.className}
                                        onChange={updateField}
                                        placeholder="e.g. Information Science Engineering"
                                        required
                                    />
                                </label>

                                <label>
                                    Department *
                                    {yearSetup?.departments?.length ? <select
                                        name="department"
                                        value={form.department}
                                        onChange={updateField}
                                        required
                                    ><option value="">Choose department</option>{yearSetup.departments.map((department)=><option key={department}>{department}</option>)}</select> : <input name="department" value={form.department} onChange={updateField} placeholder="e.g. Computer Science" required />}
                                </label>

                                <label>
                                    Semester *
                                    <select
                                        name="semester"
                                        value={form.semester}
                                        onChange={updateField}
                                        required
                                    >
                                        {(yearSetup?.semesters?.length ? yearSetup.semesters : Array.from({ length: 12 }, (_, index) => index + 1)).map(
                                            (semester) => (
                                                <option key={semester} value={semester}>
                                                    Semester {semester}
                                                </option>
                                            )
                                        )}
                                    </select>
                                </label>

                                <label>
                                    Section *
                                    <input
                                        name="section"
                                        value={form.section}
                                        onChange={updateField}
                                        placeholder="e.g. A"
                                        maxLength={10}
                                        required
                                    />
                                </label>

                                <label>
                                    Academic Year *
                                    <input name="academicYear" value={yearSetup?.year || form.academicYear} readOnly required />
                                </label>

                                <label>Is student strength known for this section?
                                    <select value={String(form.studentStrengthRequired)} onChange={(event) => setForm((current) => ({ ...current, studentStrengthRequired: event.target.value === "true", studentStrength: event.target.value === "true" ? current.studentStrength : "" }))}><option value="false">No</option><option value="true">Yes</option></select>
                                </label>
                                {form.studentStrengthRequired && <label>Student strength *
                                    <input type="number" min="1" step="1" name="studentStrength" required value={form.studentStrength} onChange={updateField} />
                                </label>}
                                <label>Does this section need to be divided into batches?
                                    <select value={String(form.hasBatches)} onChange={(event) => setForm((current) => ({ ...current, hasBatches: event.target.value === "true", batchCount: event.target.value === "true" ? String(current.batches.length || 1) : "", batches: event.target.value === "true" && !current.batches.length ? [{ name: "Batch 1", studentCount: "" }] : event.target.value === "false" ? [] : current.batches }))}><option value="false">No</option><option value="true">Yes</option></select>
                                </label>
                                {form.hasBatches && <div className="class-batches-editor"><label>Number of batches *<input type="number" min="1" max="20" required value={form.batchCount} onChange={(event) => setForm((current) => { const count = event.target.value === "" ? 0 : Math.min(20, Number(event.target.value)); const batches = Array.from({ length: count }, (_, index) => current.batches[index] || { name: `Batch ${index + 1}`, studentCount: "" }); return { ...current, batchCount: event.target.value, batches }; })} /></label><strong>Batch configuration</strong>{form.batches.map((batch, index) => <div className="class-batch-row" key={index}><label>Batch name<input required value={batch.name} onChange={(event) => setForm((current) => ({ ...current, batches: current.batches.map((item, i) => i === index ? { ...item, name: event.target.value } : item) }))} placeholder={`Batch ${index + 1}`} /></label><label>Student count (optional)<input type="number" min="1" step="1" value={batch.studentCount} onChange={(event) => setForm((current) => ({ ...current, batches: current.batches.map((item, i) => i === index ? { ...item, studentCount: event.target.value } : item) }))} /></label><button type="button" onClick={() => setForm((current) => { const batches = current.batches.filter((_, i) => i !== index); return { ...current, batches, batchCount: String(batches.length) }; })}>Remove</button></div>)}<label><input type="checkbox" checked={form.allStudentsAllocatedToBatches} onChange={(event) => setForm((current) => ({ ...current, allStudentsAllocatedToBatches: event.target.checked }))} /> All students are expected to be allocated</label><button type="button" onClick={() => setForm((current) => { const batches = [...current.batches, { name: `Batch ${current.batches.length + 1}`, studentCount: "" }]; return { ...current, batches, batchCount: String(batches.length) }; })}>Add batch</button></div>}

                                <label>
                                    Preferred classroom (optional)
                                    <input name="preferredRoom" value={form.preferredRoom} onChange={updateField} placeholder="e.g. LHC301" />
                                </label>

                                <label className="classes-teacher-select">
                                    Class Teacher (optional)
                                    <select
                                        name="classTeacher"
                                        value={form.classTeacher}
                                        onChange={updateField}
                                    >
                                        <option value="">Not assigned</option>
                                        {teachers.map((teacher) => (
                                            <option key={teacher._id} value={teacher._id}>
                                                {teacher.teacherId} — {teacher.name}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </div>

                            <div className="classes-modal-actions">
                                <button
                                    type="button"
                                    className="classes-secondary-btn"
                                    onClick={resetForm}
                                    disabled={saving}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="classes-primary-btn"
                                    disabled={saving}
                                >
                                    {saving && (
                                        <LoaderCircle className="classes-spinner" size={17} />
                                    )}
                                    {editingId ? "Save Changes" : "Save Class"}
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </div>
    );
}
