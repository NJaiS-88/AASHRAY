import axios from 'axios';

const axiosClient = axios.create({
    baseURL: (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) || 'http://localhost:5000/api',
    withCredentials: true,
    timeout: 55000,
});

axiosClient.interceptors.request.use((config) => {
    try {
        const stored = localStorage.getItem('user');
        if (stored) {
            const user = JSON.parse(stored);
            if (user?.token) {
                config.headers.Authorization = `Bearer ${user.token}`;
            }
        }
    } catch (e) {
        // ignore parse error
    }
    return config;
});

export default axiosClient;
