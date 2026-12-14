import { useCallback, useEffect, useState } from "react";
import {
    Plus,
    Search,
    Pencil,
    Trash2,
    BookOpen,
    FlaskConical,
    X,
    LoaderCircle,
} from "lucide-react";
import api from "../services/api";
import "./Subjects.css";

const initialForm = {
    subjectCode: "",
    subjectName: "",
    department: "",
    semester: "1",
    credits: "0",
    weeklyLectures: "3",
    lectureDuration: "60",
    requiresLab: false,
    labSessionsPerWeek: "0",
    seminarSessionsPerWeek: "0",
    assignedTeachers: [],
};

export default function Subjects() {
    const [subjects, setSubjects] = useState([]);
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
            const [subjectResponse, teacherResponse, yearResponse] = await Promise.all([
                api.get("/subjects"),
                api.get("/teachers"),
                api.get(`/academic-years/${yearId}`),
            ]);

            setSubjects(subjectResponse.data.data || []);
            setTeachers(teacherResponse.data.data || []);
            setYearSetup(yearResponse.data.data);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                "Unable to load subjects. Check the backend connection."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const updateField = (event) => {
        const { name, value, type, checked } = event.target;

        setForm((previous) => ({
            ...previous,
            [name]: type === "checkbox" ? checked : value,
            ...(name === "requiresLab" && !checked
                ? { labSessionsPerWeek: "0" }
                : {}),
        }));
    };

    const resetForm = () => {
        setForm(initialForm);
        setEditingId(null);
        setShowForm(false);
    };

    const openEdit = (subject) => {
        setForm({
            subjectCode: subject.subjectCode || "",
            subjectName: subject.subjectName || "",
            department: subject.department || "",
            semester: String(subject.semester ?? 1),
            credits: String(subject.credits ?? 0),
            weeklyLectures: String(subject.weeklyLectures ?? 3),
            lectureDuration: String(subject.lectureDuration ?? 60),
            requiresLab: Boolean(subject.requiresLab),
            labSessionsPerWeek: String(subject.labSessionsPerWeek ?? 0),
            seminarSessionsPerWeek: String(subject.seminarSessionsPerWeek ?? 0),
            assignedTeachers: (subject.assignedTeachers || []).map((teacher) =>
                typeof teacher === "string" ? teacher : teacher._id
            ),
        });

        setEditingId(subject._id);
        setShowForm(true);
        setError("");
        setSuccess("");
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        setSuccess("");

        const payload = {
            ...form,
            subjectCode: form.subjectCode.trim().toUpperCase(),
            subjectName: form.subjectName.trim(),
            department: form.department.trim(),
            semester: Number(form.semester),
            credits: Number(form.credits),
            weeklyLectures: Number(form.weeklyLectures),
            lectureDuration: Number(form.lectureDuration),
            labSessionsPerWeek: form.requiresLab
                ? Number(form.labSessionsPerWeek)
                : 0,
            seminarSessionsPerWeek: Number(form.seminarSessionsPerWeek),
        };

        try {
            if (editingId) {
                await api.put(`/subjects/${editingId}`, payload);
                setSuccess("Subject updated successfully.");
            } else {
                await api.post("/subjects", payload);
                setSuccess("Subject added successfully.");
            }

            resetForm();
            await loadData();
        } catch (err) {
            setError(
                err.response?.data?.error ||
                err.response?.data?.message ||
                "Unable to save subject."
            );
        } finally {
            setSaving(false);
        }
    };

    const deleteSubject = async (subject) => {
        const confirmed = window.confirm(
            `Delete ${subject.subjectName} (${subject.subjectCode})?`
        );

        if (!confirmed) return;

        setError("");
        setSuccess("");

        try {
            await api.delete(`/subjects/${subject._id}`);
            setSuccess("Subject deleted successfully.");
            await loadData();
        } catch (err) {
            setError(
                err.response?.data?.error ||
                err.response?.data?.message ||
                "Unable to delete subject."
            );
        }
    };

    const filteredSubjects = subjects.filter((subject) => {
        const text =
            `${subject.subjectCode} ${subject.subjectName} ${subject.department} ${subject.semester}`
                .toLowerCase();

        return text.includes(search.toLowerCase());
    });

    return (
        <div className="subjects-page">
            <div className="subjects-heading">
                <div>
                    <span className="subjects-eyebrow">ACADEMIC MANAGEMENT</span>
                    <h1>Subjects</h1>
                    <p>Manage subjects, weekly lectures, labs and teacher assignments.</p>
                </div>

                <button
                    className="subjects-primary-btn"
                    onClick={() => {
                        resetForm();
                        setShowForm(true);
                        setError("");
                        setSuccess("");
                    }}
                >
                    <Plus size={18} />
                    Add Subject
                </button>
            </div>

            {error && (
                <div className="subjects-alert subjects-alert-error">
                    {error}
                    <button onClick={() => setError("")} aria-label="Dismiss error">
                        <X size={16} />
                    </button>
                </div>
            )}

            {success && (
                <div className="subjects-alert subjects-alert-success">
                    {success}
                    <button
                        onClick={() => setSuccess("")}
                        aria-label="Dismiss success message"
                    >
                        <X size={16} />
                    </button>
                </div>
            )}

            <div className="subjects-summary">
                <div className="subjects-summary-card">
                    <span className="subjects-summary-icon">
                        <BookOpen size={21} />
                    </span>
                    <div>
                        <span>Total Subjects</span>
                        <strong>{subjects.length}</strong>
                    </div>
                </div>

                <div className="subjects-summary-card">
                    <span className="subjects-summary-icon subjects-lab-icon">
                        <FlaskConical size={21} />
                    </span>
                    <div>
                        <span>Lab Subjects</span>
                        <strong>{subjects.filter((item) => item.requiresLab).length}</strong>
                    </div>
                </div>

                <div className="subjects-summary-card">
                    <span className="subjects-summary-icon subjects-teacher-icon">
                        <BookOpen size={21} />
                    </span>
                    <div>
                        <span>Available Teachers</span>
                        <strong>{teachers.length}</strong>
                    </div>
                </div>
            </div>

            <div className="subjects-table-card">
                <div className="subjects-table-toolbar">
                    <div>
                        <h2>Subject Directory</h2>
                        <p>{filteredSubjects.length} subjects found</p>
                    </div>

                    <label className="subjects-search">
                        <Search size={18} />
                        <input
                            type="search"
                            placeholder="Search subjects..."
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                        />
                    </label>
                </div>

                {loading ? (
                    <div className="subjects-loading">
                        <LoaderCircle className="subjects-spinner" size={24} />
                        Loading subjects...
                    </div>
                ) : filteredSubjects.length === 0 ? (
                    <div className="subjects-empty">
                        <BookOpen size={36} />
                        <h3>{search ? "No matching subjects" : "No subjects yet"}</h3>
                        <p>
                            {search
                                ? "Try a different search term."
                                : "Add your first subject to get started."}
                        </p>

                        {!search && (
                            <button
                                className="subjects-primary-btn"
                                onClick={() => setShowForm(true)}
                            >
                                <Plus size={18} />
                                Add First Subject
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="subjects-table-wrapper">
                        <table className="subjects-table">
                            <thead>
                                <tr>
                                    <th>Subject</th>
                                    <th>Department</th>
                                    <th>Semester</th>
                                    <th>Credits</th>
                                    <th>Weekly Lectures</th>
                                    <th>Laboratory</th>
                                    <th>Teachers</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>

                            <tbody>
                                {filteredSubjects.map((subject) => (
                                    <tr key={subject._id}>
                                        <td>
                                            <div className="subjects-name-cell">
                                                <span className="subjects-code">
                                                    {subject.subjectCode}
                                                </span>
                                                <strong>{subject.subjectName}</strong>
                                            </div>
                                        </td>
                                        <td>{subject.department}</td>
                                        <td>
                                            <span className="subjects-semester">
                                                Semester {subject.semester}
                                            </span>
                                        </td>
                                        <td>{subject.credits ?? 0}</td>
                                        <td>{subject.weeklyLectures}</td>
                                        <td>
                                            {subject.requiresLab ? (
                                                <span className="subjects-badge subjects-badge-lab">
                                                    <FlaskConical size={14} />{" "}
                                                    {subject.labSessionsPerWeek} sessions/week
                                                </span>
                                            ) : (
                                                <span className="subjects-badge">No lab</span>
                                            )}
                                        </td>
                                        <td>
                                            {subject.assignedTeachers?.length
                                                ? subject.assignedTeachers
                                                    .map((teacher) =>
                                                        typeof teacher === "string"
                                                            ? teacher
                                                            : teacher.name
                                                    )
                                                    .join(", ")
                                                : "Not assigned"}
                                        </td>
                                        <td>
                                            <div className="subjects-row-actions">
                                                <button
                                                    className="subjects-icon-btn"
                                                    onClick={() => openEdit(subject)}
                                                    title="Edit subject"
                                                    aria-label={`Edit ${subject.subjectName}`}
                                                >
                                                    <Pencil size={16} />
                                                </button>
                                                <button
                                                    className="subjects-icon-btn subjects-delete-btn"
                                                    onClick={() => deleteSubject(subject)}
                                                    title="Delete subject"
                                                    aria-label={`Delete ${subject.subjectName}`}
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
                    className="subjects-modal-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) resetForm();
                    }}
                >
                    <section
                        className="subjects-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="subjects-modal-title"
                    >
                        <div className="subjects-modal-heading">
                            <div>
                                <span className="subjects-eyebrow">SUBJECT DETAILS</span>
                                <h2 id="subjects-modal-title">
                                    {editingId ? "Edit Subject" : "Add New Subject"}
                                </h2>
                            </div>
                            <button
                                className="subjects-icon-btn"
                                onClick={resetForm}
                                aria-label="Close form"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        <form onSubmit={handleSubmit}>
                            <div className="subjects-form-grid">
                                <label>
                                    Subject Code *
                                    <input
                                        name="subjectCode"
                                        value={form.subjectCode}
                                        onChange={updateField}
                                        placeholder="e.g. CS301"
                                        required
                                        maxLength={20}
                                    />
                                </label>

                                <label>
                                    Subject Name *
                                    <input
                                        name="subjectName"
                                        value={form.subjectName}
                                        onChange={updateField}
                                        placeholder="e.g. Database Management Systems"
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
                                    Credits
                                    <input type="number" name="credits" min="0" max="60" step="0.5" value={form.credits} onChange={updateField} />
                                </label>

                                <label>
                                    Weekly Lectures *
                                    <input
                                        type="number"
                                        name="weeklyLectures"
                                        min="1"
                                        max="40"
                                        value={form.weeklyLectures}
                                        onChange={updateField}
                                        required
                                    />
                                </label>

                                <label>
                                    Lecture Duration (minutes) *
                                    <select
                                        name="lectureDuration"
                                        value={form.lectureDuration}
                                        onChange={updateField}
                                        required
                                    >
                                        <option value="30">30 minutes</option>
                                        <option value="45">45 minutes</option>
                                        <option value="50">50 minutes</option>
                                        <option value="60">60 minutes</option>
                                        <option value="90">90 minutes</option>
                                        <option value="120">120 minutes</option>
                                    </select>
                                </label>

                                <label className="subjects-checkbox-field">
                                    <input
                                        type="checkbox"
                                        name="requiresLab"
                                        checked={form.requiresLab}
                                        onChange={updateField}
                                    />
                                    This subject requires a laboratory
                                </label>

                                {form.requiresLab && (
                                    <label>
                                        Lab Sessions Per Week *
                                        <input
                                            type="number"
                                            name="labSessionsPerWeek"
                                            min="1"
                                            max="10"
                                            value={form.labSessionsPerWeek}
                                            onChange={updateField}
                                            required
                                        />
                                    </label>
                                )}

                                <label>Seminar sessions per week
                                    <input type="number" name="seminarSessionsPerWeek" min="0" max="10" value={form.seminarSessionsPerWeek} onChange={updateField} />
                                </label>

                                <label className="subjects-teacher-select">
                                    Assign Teachers
                                    <select
                                        multiple
                                        value={form.assignedTeachers}
                                        onChange={(event) =>
                                            setForm((previous) => ({
                                                ...previous,
                                                assignedTeachers: Array.from(
                                                    event.target.selectedOptions,
                                                    (option) => option.value
                                                ),
                                            }))
                                        }
                                    >
                                        {teachers.map((teacher) => (
                                            <option key={teacher._id} value={teacher._id}>
                                                {teacher.teacherId} — {teacher.name}
                                            </option>
                                        ))}
                                    </select>
                                    <small>Hold Ctrl (Windows) to select multiple teachers.</small>
                                </label>
                            </div>

                            <div className="subjects-modal-actions">
                                <button
                                    type="button"
                                    className="subjects-secondary-btn"
                                    onClick={resetForm}
                                    disabled={saving}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="subjects-primary-btn"
                                    disabled={saving}
                                >
                                    {saving && (
                                        <LoaderCircle className="subjects-spinner" size={17} />
                                    )}
                                    {editingId ? "Save Changes" : "Save Subject"}
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            )}
        </div>
    );
}
