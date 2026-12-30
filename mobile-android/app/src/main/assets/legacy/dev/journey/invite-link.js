(() => {
 function service(value){const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('邀请中的服务地址不正确');return url.origin}
 function parse(value){
  const text=String(value).trim();if(/^[A-Za-z0-9_-]{16,100}$/.test(text))return {invite:text,service:''};
  const url=new URL(text);if(url.protocol!=='zhuye:'||url.hostname!=='join'||url.pathname||url.hash||url.username||url.password)throw Error('邀请链接不正确');
  if(url.searchParams.getAll('invite').length!==1||url.searchParams.getAll('service').length!==1)throw Error('邀请链接不完整');
  const invite=url.searchParams.get('invite');if(!/^[A-Za-z0-9_-]{16,100}$/.test(invite))throw Error('邀请码不正确');
  return {invite,service:service(url.searchParams.get('service'))};
 }
 function format(code,base){const item=parse(code);return 'zhuye://join?'+new URLSearchParams({invite:item.invite,service:service(base)})}
 function pending(){try{const item=JSON.parse(sessionStorage.getItem('zhuye-invite'));if(item&&Date.now()-item.time<1800000)return item;clear()}catch{}return null}
 function clear(){sessionStorage.removeItem('zhuye-invite')}
 window.ZhuyeInvite={parse,format,pending,clear,remember:item=>sessionStorage.setItem('zhuye-invite',JSON.stringify({...item,time:Date.now()}))};
})();
