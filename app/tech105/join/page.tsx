'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import '../assessment.css';
export default function Tech105Join(){
 const [code,setCode]=useState('');const router=useRouter();
 return <main className="tech105-course"><div className="wrap"><p className="meta">Blueprint Reading · Spring 2027</p><section className="panel"><h1>Join your assessment</h1><p>Enter the class code provided by your instructor. Use the same browser to resume saved work or check your released score.</p><form onSubmit={e=>{e.preventDefault();if(/^[A-Z0-9-]{4,32}$/i.test(code.trim()))router.push('/tech105/join/'+encodeURIComponent(code.trim().toUpperCase()));}}><label>Class code<input value={code} onChange={e=>setCode(e.target.value)} maxLength={32} autoCapitalize="characters" autoComplete="off" required pattern={'[A-Za-z0-9\\-]{4,32}'}/></label><button type="submit">Open assessment</button></form></section></div></main>;
}
