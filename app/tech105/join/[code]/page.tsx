'use client';
import {use} from 'react';
import GradedAssessment from '../GradedAssessment';
export default function Tech105AssessmentPage({params}:{params:Promise<{code:string}>}){const {code}=use(params);return <GradedAssessment key={code} code={code.toUpperCase()}/>;}
