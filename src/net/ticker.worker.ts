// 뒤로 간 탭은 타이머가 1분까지 늦어진다. 워커의 타이머는 그렇지 않아 접속 신호에 쓴다.
setInterval(() => postMessage(0), 3000);
export {};
