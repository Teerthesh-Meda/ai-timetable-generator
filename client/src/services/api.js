import axios from "axios";

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
    headers: {
        "Content-Type": "application/json",
    },
    timeout: 10000,
});

api.interceptors.request.use((config) => {
    const academicYearId = localStorage.getItem("academicYearId");
    if (academicYearId) config.headers["X-Academic-Year-Id"] = academicYearId;
    return config;
});

export default api;
