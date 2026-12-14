import { useCallback, useEffect, useState } from "react";
import {
    Plus,
    Search,
    Pencil,
    Trash2,
    Users,
    RefreshCw,
    X,
    AlertCircle,
    CheckCircle2,
    Mail,
    Clock,
} from "lucide-react";
import api from "../services/api";
import "./Teachers.css";

const DAYS = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
];

const EMPTY_FORM = {
    teacherId: "",
    name: "",
    email: "",
    department: "",
    subjectsText: "",
    maxWeeklyHours: 20,
    availableDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    availableSlotsText: "[]",
};

function getErrorMessage(error) {
    if (error.response?.data?.message) {
        return error.response.data.message;
    }

    if (error.response?.data?.error) {
        return error.response.data.error;
    }

    if (error.code === "ECONNABORTED") {
        return "The server took too long to respond. Please try again.";
    }

    if (error.code === "ERR_NETWORK") {
        return "Cannot connect to the backend. Make sure your Express server is running on port 5050.";
    }

    return "Something went wrong. Please try again.";
}

export default function Teachers() {
    const [teachers, setTeachers] = useState([]);
    const [yearSetup, setYearSetup] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [search, setSearch] = useState("");
    const [showForm, setShowForm] = useState(false);
    const [editingTeacher, setEditingTeacher] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const loadTeachers = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const yearId = localStorage.getItem("academicYearId");
            const [response, yearResponse] = await Promise.all([api.get("/teachers"), api.get(`/academic-years/${yearId}`)]);
            setTeachers(response.data.data || []);
            setYearSetup(yearResponse.data.data);
        } catch (requestError) {
            setError(getErrorMessage(requestError));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadTeachers();
    }, [loadTeachers]);

    const openAddForm = () => {
        setEditingTeacher(null);
        setForm({ ...EMPTY_FORM });
        setError("");
        setNotice("");
        setShowForm(true);
    };

    const openEditForm = (teacher) => {
        setEditingTeacher(teacher);

        setForm({
            teacherId: teacher.teacherId || "",
            name: teacher.name || "",
            email: teacher.email || "",
            department: teacher.department || "",
            subjectsText: (teacher.subjects || []).join(", "),
            maxWeeklyHours: teacher.maxWeeklyHours ?? 20,
            availableDays: teacher.availableDays?.length
                ? [...teacher.availableDays]
                : [],
            availableSlotsText: JSON.stringify(teacher.availableSlots || [], null, 2),
        });

        setError("");
        setNotice("");
        setShowForm(true);
    };

    const closeForm = () => {
        if (saving) return;

        setShowForm(false);
        setEditingTeacher(null);
        setForm({ ...EMPTY_FORM });
    };

    const updateField = (event) => {
        const { name, value } = event.target;

        setForm((current) => ({
            ...current,
            [name]: value,
        }));
    };

    const toggleDay = (day) => {
        setForm((current) => ({
            ...current,
            availableDays: current.availableDays.includes(day)
                ? current.availableDays.filter((item) => item !== day)
                : [...current.availableDays, day],
        }));
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");
        setNotice("");

        if (!form.availableDays.length) {
            setError("Select at least one available working day.");
            return;
        }

        const subjects = form.subjectsText
            .split(",")
            .map((subject) => subject.trim())
            .filter(Boolean);

        let availableSlots;
        try { availableSlots = JSON.parse(form.availableSlotsText || "[]"); if (!Array.isArray(availableSlots)) throw new Error(); }
        catch { setError("Availability time slots must be a JSON array."); return; }
        const payload = {
            teacherId: form.teacherId.trim(),
            name: form.name.trim(),
            email: form.email.trim(),
            department: form.department.trim(),
            subjects,
            maxWeeklyHours: Number(form.maxWeeklyHours),
            availableDays: form.availableDays,
            availableSlots,
        };

        if (!payload.teacherId || !payload.name || !payload.department) {
            setError("Teacher ID, name, and department are required.");
            return;
        }

        if (
            !Number.isInteger(payload.maxWeeklyHours) ||
            payload.maxWeeklyHours < 1 ||
            payload.maxWeeklyHours > 60
        ) {
            setError("Weekly workload must be a whole number between 1 and 60.");
            return;
        }

        setSaving(true);

        try {
            if (editingTeacher) {
                await api.put(`/teachers/${editingTeacher._id}`, payload);
                setNotice("Teacher updated successfully.");
            } else {
                await api.post("/teachers", payload);
                setNotice("Teacher added successfully.");
            }

            setShowForm(false);
            setEditingTeacher(null);
            setForm({ ...EMPTY_FORM });

            await loadTeachers();
        } catch (requestError) {
            setError(getErrorMessage(requestError));
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (teacher) => {
        const confirmed = window.confirm(
            `Delete ${teacher.name} (${teacher.teacherId})? This cannot be undone.`
        );

        if (!confirmed) return;

        setError("");
        setNotice("");

        try {
            await api.delete(`/teachers/${teacher._id}`);
            setTeachers((current) =>
                current.filter((item) => item._id !== teacher._id)
            );
            setNotice(`${teacher.name} was deleted successfully.`);
        } catch (requestError) {
            setError(getErrorMessage(requestError));
        }
    };

    const filteredTeachers = teachers.filter((teacher) => {
        const query = search.toLowerCase();

        return [
            teacher.teacherId,
            teacher.name,
            teacher.email,
            teacher.department,
            ...(teacher.subjects || []),
        ]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(query));
    });

    return (
        <section className="teachers-page">
            <div className="teachers-heading">
                <div>
                    <div className="teachers-eyebrow">
                        <Users size={15} />
                        FACULTY MANAGEMENT
                    </div>

                    <h1>Teachers</h1>

                    <p>
                        Manage faculty details, teaching subjects, availability, and
                        weekly workloads.
                    </p>
                </div>

                <button className="teachers-primary-button" onClick={openAddForm}>
                    <Plus size={18} />
                    Add teacher
                </button>
            </div>

            <div className="teacher-summary-grid">
                <article className="teacher-summary-card">
                    <span className="teacher-summary-icon">
                        <Users size={20} />
                    </span>
                    <div>
                        <span>Total teachers</span>
                        <strong>{teachers.length}</strong>
                    </div>
                </article>

                <article className="teacher-summary-card">
                    <span className="teacher-summary-icon subjects-summary-icon">
                        <Mail size={20} />
                    </span>
                    <div>
                        <span>With email</span>
                        <strong>
                            {teachers.filter((teacher) => teacher.email).length}
                        </strong>
                    </div>
                </article>

                <article className="teacher-summary-card">
                    <span className="teacher-summary-icon hours-summary-icon">
                        <Clock size={20} />
                    </span>
                    <div>
                        <span>Total weekly hours</span>
                        <strong>
                            {teachers.reduce(
                                (total, teacher) =>
                                    total + Number(teacher.maxWeeklyHours || 0),
                                0
                            )}
                        </strong>
                    </div>
                </article>
            </div>

            {error && (
                <div className="teachers-alert teachers-alert-error" role="alert">
                    <AlertCircle size={19} />
                    <div>
                        <strong>Something needs attention</strong>
                        <p>{error}</p>
                    </div>
                    <button
                        className="teachers-alert-close"
                        onClick={() => setError("")}
                        aria-label="Dismiss error"
                    >
                        <X size={17} />
                    </button>
                </div>
            )}

            {notice && (
                <div className="teachers-alert teachers-alert-success" role="status">
                    <CheckCircle2 size={19} />
                    <p>{notice}</p>
                    <button
                        className="teachers-alert-close"
                        onClick={() => setNotice("")}
                        aria-label="Dismiss message"
                    >
                        <X size={17} />
                    </button>
                </div>
            )}

            <article className="teachers-table-card">
                <div className="teachers-table-heading">
                    <div>
                        <h2>Faculty directory</h2>
                        <p>
                            {filteredTeachers.length}{" "}
                            {filteredTeachers.length === 1 ? "teacher" : "teachers"} found
                        </p>
                    </div>

                    <div className="teachers-table-actions">
                        <label className="teachers-search">
                            <Search size={17} />
                            <input
                                type="search"
                                placeholder="Search teachers..."
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                            />
                        </label>

                        <button
                            className="teachers-refresh-button"
                            onClick={loadTeachers}
                            disabled={loading}
                            title="Refresh teacher list"
                            aria-label="Refresh teacher list"
                        >
                            <RefreshCw
                                size={17}
                                className={loading ? "teachers-spinning" : ""}
                            />
                        </button>
                    </div>
                </div>

                {loading ? (
                    <div className="teachers-empty-state">
                        <RefreshCw className="teachers-spinning" size={26} />
                        <strong>Loading teachers...</strong>
                        <p>Connecting to your backend.</p>
                    </div>
                ) : filteredTeachers.length === 0 ? (
                    <div className="teachers-empty-state">
                        <div className="teachers-empty-icon">
                            <Users size={27} />
                        </div>

                        <strong>
                            {search ? "No matching teachers" : "No teachers yet"}
                        </strong>

                        <p>
                            {search
                                ? "Try another search term."
                                : "Add your first teacher to begin setting up your timetable."}
                        </p>

                        {!search && (
                            <button
                                className="teachers-primary-button"
                                onClick={openAddForm}
                            >
                                <Plus size={17} />
                                Add your first teacher
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="teachers-table-wrapper">
                        <table className="teachers-table">
                            <thead>
                                <tr>
                                    <th>TEACHER</th>
                                    <th>DEPARTMENT</th>
                                    <th>SUBJECTS</th>
                                    <th>WEEKLY HOURS</th>
                                    <th>AVAILABLE DAYS</th>
                                    <th>ACTIONS</th>
                                </tr>
                            </thead>

                            <tbody>
                                {filteredTeachers.map((teacher) => (
                                    <tr key={teacher._id}>
                                        <td>
                                            <div className="teacher-identity">
                                                <div className="teacher-avatar">
                                                    {(teacher.name || "?")
                                                        .trim()
                                                        .charAt(0)
                                                        .toUpperCase()}
                                                </div>

                                                <div>
                                                    <strong>{teacher.name}</strong>
                                                    <span>{teacher.teacherId}</span>
                                                    {teacher.email && (
                                                        <small>{teacher.email}</small>
                                                    )}
                                                </div>
                                            </div>
                                        </td>

                                        <td>
                                            <span className="teacher-department">
                                                {teacher.department}
                                            </span>
                                        </td>

                                        <td>
                                            <div className="teacher-subject-list">
                                                {(teacher.subjects || []).length ? (
                                                    teacher.subjects.map((subject) => (
                                                        <span className="teacher-subject-tag" key={subject}>
                                                            {subject}
                                                        </span>
                                                    ))
                                                ) : (
                                                    <span className="teacher-muted">Not assigned</span>
                                                )}
                                            </div>
                                        </td>

                                        <td>
                                            <span className="teacher-hours">
                                                {teacher.maxWeeklyHours} hrs
                                            </span>
                                        </td>

                                        <td>
                                            <div className="teacher-days">
                                                {(teacher.availableDays || []).length
                                                    ? teacher.availableDays.join(", ")
                                                    : "Not set"}
                                            </div>
                                        </td>

                                        <td>
                                            <div className="teacher-row-actions">
                                                <button
                                                    className="teacher-edit-button"
                                                    onClick={() => openEditForm(teacher)}
                                                    title="Edit teacher"
                                                    aria-label={`Edit ${teacher.name}`}
                                                >
                                                    <Pencil size={16} />
                                                </button>

                                                <button
                                                    className="teacher-delete-button"
                                                    onClick={() => handleDelete(teacher)}
                                                    title="Delete teacher"
                                                    aria-label={`Delete ${teacher.name}`}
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
            </article>

            {showForm && (
                <div
                    className="teacher-modal-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) closeForm();
                    }}
                >
                    <section
                        className="teacher-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="teacher-modal-title"
                    >
                        <div className="teacher-modal-header">
                            <div>
                                <h2 id="teacher-modal-title">
                                    {editingTeacher ? "Edit teacher" : "Add a teacher"}
                                </h2>
                                <p>
                                    Enter faculty information and teaching availability.
                                </p>
                            </div>

                            <button
                                className="teachers-refresh-button"
                                onClick={closeForm}
                                disabled={saving}
                                aria-label="Close form"
                            >
                                <X size={19} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit}>
                            <div className="teacher-form-grid">
                                <label className="teacher-form-field">
                                    <span>Teacher ID *</span>
                                    <input
                                        name="teacherId"
                                        value={form.teacherId}
                                        onChange={updateField}
                                        placeholder="e.g. T001"
                                        required
                                        maxLength={30}
                                    />
                                </label>

                                <label className="teacher-form-field">
                                    <span>Full name *</span>
                                    <input
                                        name="name"
                                        value={form.name}
                                        onChange={updateField}
                                        placeholder="e.g. Rahul Sharma"
                                        required
                                        maxLength={100}
                                    />
                                </label>

                                <label className="teacher-form-field">
                                    <span>Email address</span>
                                    <input
                                        name="email"
                                        type="email"
                                        value={form.email}
                                        onChange={updateField}
                                        placeholder="teacher@college.edu"
                                        maxLength={150}
                                    />
                                </label>

                                <label className="teacher-form-field">
                                    <span>Department *</span>
                                    {yearSetup?.departments?.length ? <select
                                        name="department"
                                        value={form.department}
                                        onChange={updateField}
                                        required
                                    ><option value="">Choose department</option>{yearSetup.departments.map((department)=><option key={department}>{department}</option>)}</select> : <input name="department" value={form.department} onChange={updateField} placeholder="e.g. Computer Science" required maxLength={100} />}
                                </label>

                                <label className="teacher-form-field teacher-form-full">
                                    <span>Subjects</span>
                                    <input
                                        name="subjectsText"
                                        value={form.subjectsText}
                                        onChange={updateField}
                                        placeholder="Java, DBMS, Operating Systems"
                                    />
                                    <small>Separate subjects with commas.</small>
                                </label>

                                <label className="teacher-form-field teacher-form-full">
                                    <span>Maximum weekly teaching hours *</span>
                                    <input
                                        name="maxWeeklyHours"
                                        type="number"
                                        min="1"
                                        max="60"
                                        step="1"
                                        value={form.maxWeeklyHours}
                                        onChange={updateField}
                                        required
                                    />
                                </label>
                            </div>

                            <fieldset className="teacher-days-fieldset">
                                <legend>Available days *</legend>

                                <div className="teacher-day-options">
                                    {DAYS.map((day) => (
                                        <label
                                            key={day}
                                            className={`teacher-day-option ${form.availableDays.includes(day) ? "selected" : ""
                                                }`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={form.availableDays.includes(day)}
                                                onChange={() => toggleDay(day)}
                                            />
                                            {day.slice(0, 3)}
                                        </label>
                                    ))}
                                </div>
                            </fieldset>

                            <label className="teacher-form-field teacher-form-full"><span>Available time slots (optional JSON)</span><textarea rows="3" value={form.availableSlotsText} onChange={(event)=>setForm({...form,availableSlotsText:event.target.value})} placeholder={'[{"day":"Monday","startTime":"09:00","endTime":"12:00"}]'}/><small>Leave as [] to use available days only.</small></label>

                            {error && (
                                <div className="teacher-form-error" role="alert">
                                    <AlertCircle size={17} />
                                    <span>{error}</span>
                                </div>
                            )}

                            <div className="teacher-modal-footer">
                                <button
                                    type="button"
                                    className="teacher-cancel-button"
                                    onClick={closeForm}
                                    disabled={saving}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="teachers-primary-button"
                                    disabled={saving}
                                >
                                    {saving ? (
                                        <>
                                            <RefreshCw
                                                size={16}
                                                className="teachers-spinning"
                                            />
                                            Saving...
                                        </>
                                    ) : (
                                        <>
                                            <Plus size={17} />
                                            {editingTeacher ? "Save changes" : "Add teacher"}
                                        </>
                                    )}
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </section>
    );
}
