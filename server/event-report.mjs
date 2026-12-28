import {PDFDocument} from 'pdfkit';
export function eventCsv(report){
 const cell=value=>'"'+String(value??'').replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';
 return '\ufeff'+[['Event',report.event.title],['Event ID',report.event.id],['Status',report.event.displayStatus],['Venue',report.event.venue],['Start (UTC)',report.event.start_at],['Total registrations',report.totalRegistrations],['Valid registrations',report.validRegistrations],['Cancelled registrations',report.cancelledRegistrations],['Checked in',report.checkedIn],['Attendance rate (%)',report.attendanceRate],['Committee tasks',report.tasks],['Tasks completed',report.tasksDone],['Logistics items',report.materials],['Logistics ready',report.materialsReady]].map(row=>row.map(cell).join(',')).join('\r\n');
}
export function eventPdf(report){return new Promise((resolve,reject)=>{
 const doc=new PDFDocument({size:'A4',margin:48}),chunks=[];
 doc.on('data',c=>chunks.push(c));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);
 doc.font('Helvetica-Bold').fontSize(20).text('Mutiara Connect');doc.moveDown(.4).fontSize(14).text('Event participation and operations report');
 doc.moveDown().font('Helvetica').fontSize(10).text('Generated '+new Date().toISOString());doc.text('Simulated coursework activity. Not an official public notice.');doc.moveDown();
 doc.font('Helvetica-Bold').fontSize(13).text(report.event.title);doc.font('Helvetica').fontSize(10).text('Event ID: '+report.event.id).text('Status: '+report.event.displayStatus).text('Venue: '+report.event.venue).text('Starts (UTC): '+report.event.start_at);doc.moveDown();
 for(const [label,value] of [['Total registrations',report.totalRegistrations],['Valid registrations',report.validRegistrations],['Cancelled registrations',report.cancelledRegistrations],['Checked in',report.checkedIn],['Attendance rate',report.attendanceRate+'%'],['Committee tasks completed',report.tasksDone+' / '+report.tasks],['Logistics items ready',report.materialsReady+' / '+report.materials]])doc.fontSize(11).text(label+': '+value).moveDown(.35);
 doc.moveDown().fontSize(9).text('Attendance rate = checked-in valid registrations / all valid registrations. Zero registrations gives 0%. Cancelled registrations are excluded.');doc.end();
});}
