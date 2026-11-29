; Retire the old product registration only when upgrading the very same folder.
; Separate installations and the shared reading-data directory remain untouched.
!macro NSIS_HOOK_POSTINSTALL
  ReadRegStr $R0 SHCTX "Software\Microsoft\Windows\CurrentVersion\Uninstall\Tomato Reader" "InstallLocation"
  StrCpy $R1 '$\"$INSTDIR$\"'
  ${If} $R0 == $R1
    DeleteRegKey SHCTX "Software\Microsoft\Windows\CurrentVersion\Uninstall\Tomato Reader"
  ${EndIf}

  StrCpy $R0 "$PROGRAMFILES64\墨屿"
  ${If} $UpdateMode <> 1
  ${AndIf} $INSTDIR == $R0
    ExecWait '"$INSTDIR\tomato-reader.exe" --installer-startup enable' $R1
    ${If} $R1 != 0
      DetailPrint "Moyu Reader was installed. Enable logon startup in Settings."
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  StrCpy $R0 "$PROGRAMFILES64\墨屿"
  ${If} $UpdateMode <> 1
  ${AndIf} $INSTDIR == $R0
  ${AndIf} ${FileExists} "$INSTDIR\tomato-reader.exe"
    ExecWait '"$INSTDIR\tomato-reader.exe" --installer-startup remove' $R1
    ${If} $R1 != 0
      MessageBox MB_ICONSTOP "Moyu Reader could not remove its logon task."
      Abort
    ${EndIf}
  ${EndIf}
!macroend
