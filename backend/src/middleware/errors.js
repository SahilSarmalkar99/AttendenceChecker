export function notFound(req,res){res.status(404).json({message:'Route not found'});}
export function errorHandler(err,req,res,next){
  if(err?.name==='ValidationError') return res.status(400).json({message:err.message});
  if(err?.code===11000) return res.status(409).json({message:'A record with this value already exists'});
  const status=err.status||500;
  if(status>=500) console.error({message:err.message,stack:process.env.NODE_ENV==='development'?err.stack:undefined});
  res.status(status).json({message:status>=500?'Unexpected server error':err.message||'Request failed'});
}
