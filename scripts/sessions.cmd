@echo off
setlocal enabledelayedexpansion
set BRIDGE_DIR=%~dp0..
set DATA_FILE=%BRIDGE_DIR%\data\sessions.json
set CONV_DIR=%BRIDGE_DIR%\conversations

if not exist "%DATA_FILE%" (
  echo No sessions found.
  exit /b 0
)

if "%1"=="" goto :list
if "%1"=="list" goto :list
if "%1"=="show" goto :show
if "%1"=="resume" goto :resume
if "%1"=="help" goto :help
goto :list

:list
echo.
echo === Feishu-Claude Bridge Sessions ===
node -e "const s=require('%DATA_FILE:\=\\%'); s.sessions.slice().sort((a,b)=>new Date(b.updatedAt)-new Date(a.updatedAt)).forEach((s,i)=>{const t=new Date(s.updatedAt).toLocaleString('zh-CN');console.log(`${i+1}. ${s.sessionId.slice(0,8)}...  chat: ${s.chatId.slice(0,12)}...  ${t}`)});"
echo.
echo Usage: sessions [list^|show ^<num^>^|resume ^<num^>^|help]
goto :eof

:show
if "%2"=="" (
  echo Usage: sessions show ^<number^>
  exit /b 1
)
node -e "const s=require('%DATA_FILE:\=\\%'); const idx=parseInt(process.argv[1])-1; if(!s.sessions[idx]){console.log('Not found');process.exit(1)} const sid=s.sessions[idx].sessionId; const fs=require('fs'); const p=require('path'); const m=p.join('%CONV_DIR:\=\\%',sid+'.md'); console.log('Session: '+sid); console.log('Chat: '+sid); if(fs.existsSync(m)){console.log(fs.readFileSync(m,'utf8').slice(0,3000))}else{console.log('(no local transcript)')}" %2
goto :eof

:resume
if "%2"=="" (
  echo Usage: sessions resume ^<number^>
  exit /b 1
)
for /f "delims=" %%i in ('node -e "const s=require('%DATA_FILE:\=\\%'); const idx=parseInt(process.argv[1])-1; if(!s.sessions[idx]){console.log('NOTFOUND')}else{console.log(s.sessions[idx].sessionId)}" %2') do set SID=%%i
if "%SID%"=="NOTFOUND" (
  echo Session not found.
  exit /b 1
)
echo Resuming session: %SID%
claude --resume %SID%
goto :eof

:help
echo Feishu-Claude Bridge - Session Manager
echo.
echo   sessions            List all sessions
echo   sessions show ^<n^>   Show session transcript
echo   sessions resume ^<n^> Resume session in Claude Code
echo   sessions help       This help
goto :eof
