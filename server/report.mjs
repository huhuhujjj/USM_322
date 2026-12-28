import { PDFDocument } from 'pdfkit';
export function buildAnalyticsPdf(state){
 return new Promise((resolve,reject)=>{
  const doc=new PDFDocument({size:'A4',margin:48,bufferPages:true,info:{Title:'Mutiara Connect construction analytics',Author:'Mutiara Connect'}}),chunks=[];
  doc.on('data',c=>chunks.push(c));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);
  doc.font('Helvetica-Bold').fontSize(20).text('Mutiara Connect');doc.moveDown(.3).fontSize(14).text('Construction analytics');
  doc.moveDown().font('Helvetica').fontSize(10).text('Generated '+new Date().toISOString());
  doc.text('Coursework data. Not an official Mutiara Line information service.');doc.moveDown();
  doc.fontSize(11).text(`Notices: ${state.notices.length}   Published: ${state.notices.filter(n=>n.status==='Published').length}   Pending: ${state.notices.filter(n=>n.status==='Pending').length}`);
  doc.text(`Feedback: ${state.feedbacks.length}   Schedule requests: ${state.changeRequests.length}`);doc.moveDown();
  for(const notice of state.notices){
   const title=`${notice.id}  ${notice.title}`,details=`Status: ${notice.status} | Organisation: ${notice.ownerId}\nArea: ${notice.area}\nSchedule: ${notice.startDate} to ${notice.endDate}\nImpact: ${notice.impact}`;
   const height=doc.fontSize(11).heightOfString(title)+doc.fontSize(10).heightOfString(details)+28;
   if(doc.y+height>doc.page.height-65)doc.addPage();
   doc.font('Helvetica-Bold').fontSize(11).text(title);doc.moveDown(.2);doc.font('Helvetica').fontSize(10).text(details);doc.moveDown();
  }
  const pages=doc.bufferedPageRange();for(let i=0;i<pages.count;i++){doc.switchToPage(i);doc.fontSize(9).text(`Page ${i+1} of ${pages.count}`,48,doc.page.height-40,{lineBreak:false});}
  doc.end();
 });
}
