import type {Tech105StudentAssessment,Tech105GradedReceipt} from './tech105-assessment';
export function buildTech105ResponseExport(assessment:Tech105StudentAssessment|null,studentId:string,answers:Record<string,string>,receipt:Tech105GradedReceipt|null){
 const lines=[assessment?.title||'Blueprint Reading assessment','Student ID: '+studentId,'Assessment ID: '+(assessment?.id||'See submission receipt'),'',
  'This copy contains typed responses, question references, and the submission receipt when available. It does not embed drawing files, uploaded attachments, instructor answer keys, or unsent paper annotations. A response copy does not confirm submission without a receipt.',''];
 if(assessment){for(const q of assessment.questions){lines.push(`Question ${q.number} [${q.key}]`,q.text,answers[q.key]||'(No response)');if(q.options&&answers[q.key])lines.push(q.options[answers[q.key]]||'');lines.push('');}}
 else{for(const [key,value]of Object.entries(answers))lines.push(key,value,'');}
 if(receipt)lines.push('Submission receipt: '+receipt.submission_id,'Submitted: '+receipt.submitted_at,'Status: '+receipt.status,...(receipt.status==='released'?[`Released score: ${receipt.score}/${receipt.possible_score}`,receipt.feedback||'']:[]));
 if(receipt?.status==='released'&&receipt.marks){for(const [key,mark]of Object.entries(receipt.marks))lines.push('',`Released feedback [${key}]`,`Score: ${mark.score}`,mark.feedback);}
 return lines.join('\n');
}
