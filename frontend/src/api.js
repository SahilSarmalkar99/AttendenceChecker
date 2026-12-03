import axios from 'axios';
// const api=axios.create({baseURL:import.meta.env.VITE_API_URL||'http://localhost:5000/api',withCredentials:true});
const api=axios.create({baseURL:import.meta.env.VITE_API_URL||'https://workforceos-ivory.vercel.app/login/api',withCredentials:true});
let accessToken=localStorage.getItem('attendance_access');
export const setToken=t=>{accessToken=t;if(t)localStorage.setItem('attendance_access',t);else localStorage.removeItem('attendance_access');};
api.interceptors.request.use(c=>{if(accessToken)c.headers.Authorization=`Bearer ${accessToken}`;return c;});
let refreshing=null;
api.interceptors.response.use(r=>r,async error=>{
 const original=error.config;
 if(error.response?.status===401&&!original._retry&&!original.url?.includes('/auth/login')&&!original.url?.includes('/auth/refresh')){
  original._retry=true;
  try{refreshing ||= api.post('/auth/refresh').then(({data})=>{setToken(data.accessToken);return data.accessToken;}).finally(()=>refreshing=null);const token=await refreshing;original.headers.Authorization=`Bearer ${token}`;return api(original);}
  catch{setToken(null);window.dispatchEvent(new Event('session-expired'));}
 }
 throw error;
});
export default api;
