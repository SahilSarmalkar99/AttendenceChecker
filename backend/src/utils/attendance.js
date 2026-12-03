export function distanceMeters(aLat,aLon,bLat,bLon){
 const rad=x=>x*Math.PI/180, R=6371000;
 const dLat=rad(bLat-aLat),dLon=rad(bLon-aLon);
 const a=Math.sin(dLat/2)**2+Math.cos(rad(aLat))*Math.cos(rad(bLat))*Math.sin(dLon/2)**2;
 return 2*R*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
}
export function localParts(date,timezone='Asia/Kolkata'){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date);
 return Object.fromEntries(parts.map(p=>[p.type,p.value]));
}
export function minutesBetween(a,b){return Math.max(0,Math.floor((new Date(b)-new Date(a))/60000));}
export function csvCell(value){
 let s=value==null?'':String(value);
 if(/^[=+\-@\t\r]/.test(s)) s="'"+s;
 return '"'+s.replaceAll('"','""')+'"';
}
