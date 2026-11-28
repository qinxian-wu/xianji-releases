// Test runner asset only. It is never included in the delivered application.
window.tutorTestCalls = 0;
const originalNativePromise = window.Capacitor.nativePromise;
window.Capacitor.nativePromise = function(plugin, method, options) {
  if (plugin !== 'CapacitorHttp') return originalNativePromise.call(this, plugin, method, options);
  const messages = options.data.messages;
  const start = messages.map(m => m.role).lastIndexOf('user');
  const command = messages[start].content;
  const outputs = messages.slice(start + 1).filter(m => m.role === 'tool').map(m => JSON.parse(m.content));
  const step = outputs.length;
  const id = ++window.tutorTestCalls;
  let name, args;
  if (command === '建立课程档案并完成首次辅导') {
    if (step === 0) { name='create_tutoring_source'; args={name:'校友转介'}; }
    if (step === 1) { name='create_tutoring_project'; args={title:'测试小林数学',student:'测试小林',organization:'校友转介',category:'课程辅导',billingMode:'hourly',hourlyRateCents:15000,plan:'按学生进度巩固函数',note:'仅测试数据'}; }
    if (step === 2) { name='create_tutoring_session'; args={projectId:outputs[1].record.id,title:'测试函数辅导',kind:'lesson',start:'2026-10-10T09:00',end:'2026-10-10T10:30'}; }
    if (step === 3) { name='complete_tutoring_session'; args={id:outputs[2].record.id,actualMinutes:90,note:'已完成函数基础，后续复习单调性'}; }
  } else if (command === '新增保研辅导并确认应收') {
    if (step===0) { name='create_tutoring_project';args={title:'测试小陈保研',student:'测试小陈',organization:'保研人',category:'保研辅导',billingMode:'manual',plan:'文书初稿、定稿与面试'}; }
    if (step===1) { name='create_tutoring_session';args={projectId:outputs[0].record.id,title:'测试个人陈述修改',kind:'milestone',due:'2026-10-20'}; }
    if (step===2) { name='complete_tutoring_session';args={id:outputs[1].record.id,expectedCents:30000,note:'文书初稿已完成'}; }
  } else if (['收到课程费用100元','测试超额收款'].includes(command)) {
    if(step===0){name='query_tutoring';args={kind:'tutoring_session',search:'测试函数辅导'};}
    if(step===1){name='create_tutoring_payment';args={sessionId:outputs[0].records[0].id,amountCents:command==='测试超额收款'?999999:10000,date:'2025-12-31',note:'测试部分到账'};}
  } else if (command==='更正为120元元旦到账'||command==='撤销错误收款') {
    if(step===0){name='query_tutoring';args={kind:'tutoring_payment'};}
    if(step===1){name=command==='撤销错误收款'?'void_tutoring_payment':'update_tutoring_payment';args={id:outputs[0].records[0].id,...(name.startsWith('update')?{changes:{amountCents:12000,date:'2026-01-01',note:'测试更正'}}:{})};}
  } else if (command==='档案调价为每小时200元'||command==='测试修改后网络中断') {
    if(step===0){name='query_tutoring';args={kind:'tutoring_project',search:'测试小林'};}
    if(step===1){name='update_tutoring_project';args={id:outputs[0].records[0].id,changes:command==='测试修改后网络中断'?{title:'不应保存的档案名称'}:{hourlyRateCents:20000}};}
    if(step===2&&command==='测试修改后网络中断')return Promise.reject(Error('simulated network interruption'));
  } else if(command==='查询跨年周收入') {
    if(step===0){name='query_income_summary';args={period:'week',anchor:'2026-01-01'};}
  } else throw Error('Unrecognized test prompt');
  const content=command==='查询跨年周收入'&&outputs.length?JSON.stringify(outputs[0]):'测试响应：操作已处理。';
  return Promise.resolve({status:200,data:{usage:{prompt_tokens:900,completion_tokens:100},choices:[{finish_reason:name?'tool_calls':'stop',message:name?{content:null,tool_calls:[{id:'tutor-mock-'+id,type:'function',function:{name,arguments:JSON.stringify(args)}}]}:{content}}]}});
};
return true;
