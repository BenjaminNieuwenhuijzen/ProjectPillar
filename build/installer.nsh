; Pillar — aanvulling op de installer van electron-builder.
; 1. Elke app krijgt een eigen snelkoppeling in het startmenu, met eigen pictogram en taakbalkknop.
; 2. Pillar komt bij "Openen met" te staan voor Office-, OpenDocument- en tekstbestanden, zonder de
;    standaard-app van de gebruiker voor die bestanden te veranderen.
; De lijst met extensies hoort gelijk te blijven aan OPENABLE in desktop/lib.js (een test controleert dat).

!macro pillarShortcut TYPE NAME
  CreateShortCut "$SMPROGRAMS\Pillar ${NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "--app=${TYPE}" "$INSTDIR\resources\icons\${TYPE}.ico" 0 "" "" "Pillar ${NAME}"
  ClearErrors
  WinShell::SetLnkAUMI "$SMPROGRAMS\Pillar ${NAME}.lnk" "${APP_ID}.${TYPE}"
!macroend

!macro pillarUnShortcut NAME
  WinShell::UninstShortcut "$SMPROGRAMS\Pillar ${NAME}.lnk"
  Delete "$SMPROGRAMS\Pillar ${NAME}.lnk"
!macroend

; Een soort bestand waarmee Pillar overweg kan: naam in "Openen met", pictogram en opdracht.
!macro pillarProgId ID NAME ICON
  WriteRegStr SHELL_CONTEXT "Software\Classes\Pillar.${ID}" "" "${NAME}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Pillar.${ID}\DefaultIcon" "" "$INSTDIR\resources\icons\${ICON}.ico,0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Pillar.${ID}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr SHELL_CONTEXT "Software\Classes\Pillar.${ID}\Application" "ApplicationName" "${NAME}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Pillar.${ID}\Application" "ApplicationIcon" "$INSTDIR\resources\icons\${ICON}.ico,0"
!macroend

!macro pillarOpenWith EXT ID
  WriteRegStr SHELL_CONTEXT "Software\Classes\.${EXT}\OpenWithProgids" "Pillar.${ID}" ""
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" ".${EXT}" ""
!macroend

!macro pillarUnOpenWith EXT ID
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}\OpenWithProgids" "Pillar.${ID}"
  DeleteRegKey /ifempty SHELL_CONTEXT "Software\Classes\.${EXT}\OpenWithProgids"
  DeleteRegKey /ifempty SHELL_CONTEXT "Software\Classes\.${EXT}"
!macroend

; De extensies per soort. ACTION is pillarOpenWith of pillarUnOpenWith.
!macro pillarTypes ACTION
  !insertmacro ${ACTION} "docx" "Write"
  !insertmacro ${ACTION} "doc" "Write"
  !insertmacro ${ACTION} "dotx" "Write"
  !insertmacro ${ACTION} "dot" "Write"
  !insertmacro ${ACTION} "odt" "Write"
  !insertmacro ${ACTION} "rtf" "Write"
  !insertmacro ${ACTION} "txt" "Write"
  !insertmacro ${ACTION} "md" "Write"
  !insertmacro ${ACTION} "html" "Write"
  !insertmacro ${ACTION} "htm" "Write"
  !insertmacro ${ACTION} "xlsx" "Sheets"
  !insertmacro ${ACTION} "xls" "Sheets"
  !insertmacro ${ACTION} "xlsm" "Sheets"
  !insertmacro ${ACTION} "xltx" "Sheets"
  !insertmacro ${ACTION} "ods" "Sheets"
  !insertmacro ${ACTION} "csv" "Sheets"
  !insertmacro ${ACTION} "tsv" "Sheets"
  !insertmacro ${ACTION} "pptx" "Slides"
  !insertmacro ${ACTION} "ppt" "Slides"
  !insertmacro ${ACTION} "ppsx" "Slides"
  !insertmacro ${ACTION} "pps" "Slides"
  !insertmacro ${ACTION} "potx" "Slides"
  !insertmacro ${ACTION} "odp" "Slides"
  !insertmacro ${ACTION} "ics" "Agenda"
  !insertmacro ${ACTION} "vcf" "Agenda"
  !insertmacro ${ACTION} "eml" "Mail"
  !insertmacro ${ACTION} "json" "Open"
  !insertmacro ${ACTION} "xml" "Open"
  !insertmacro ${ACTION} "png" "Draw"
  !insertmacro ${ACTION} "jpg" "Draw"
  !insertmacro ${ACTION} "jpeg" "Draw"
  !insertmacro ${ACTION} "gif" "Draw"
  !insertmacro ${ACTION} "webp" "Draw"
  !insertmacro ${ACTION} "bmp" "Draw"
  !insertmacro ${ACTION} "svg" "Draw"
  !insertmacro ${ACTION} "pillarantwoord" "Forms"
!macroend

!macro customInstall
  !insertmacro pillarShortcut "write" "Write"
  !insertmacro pillarShortcut "sheets" "Sheets"
  !insertmacro pillarShortcut "slides" "Slides"
  !insertmacro pillarShortcut "notes" "Notes"
  !insertmacro pillarShortcut "agenda" "Agenda"
  !insertmacro pillarShortcut "base" "Base"
  !insertmacro pillarShortcut "draw" "Draw"
  !insertmacro pillarShortcut "project" "Project"
  !insertmacro pillarShortcut "forms" "Forms"
  !insertmacro pillarShortcut "mail" "Mail"

  !insertmacro pillarProgId "Write" "Pillar Write" "write"
  !insertmacro pillarProgId "Sheets" "Pillar Sheets" "sheets"
  !insertmacro pillarProgId "Slides" "Pillar Slides" "slides"
  !insertmacro pillarProgId "Agenda" "Pillar Agenda" "agenda"
  !insertmacro pillarProgId "Draw" "Pillar Draw" "draw"
  !insertmacro pillarProgId "Forms" "Pillar Forms" "forms"
  !insertmacro pillarProgId "Mail" "Pillar Mail" "mail"
  !insertmacro pillarProgId "Open" "Pillar" "pillar"

  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}" "FriendlyAppName" "Pillar"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  !insertmacro pillarTypes pillarOpenWith

  ; Laat de Verkenner de nieuwe koppelingen meteen zien.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro customUnInstall
  !insertmacro pillarUnShortcut "Write"
  !insertmacro pillarUnShortcut "Sheets"
  !insertmacro pillarUnShortcut "Slides"
  !insertmacro pillarUnShortcut "Notes"
  !insertmacro pillarUnShortcut "Agenda"
  !insertmacro pillarUnShortcut "Base"
  !insertmacro pillarUnShortcut "Draw"
  !insertmacro pillarUnShortcut "Project"
  !insertmacro pillarUnShortcut "Forms"
  !insertmacro pillarUnShortcut "Mail"

  !insertmacro pillarTypes pillarUnOpenWith
  ; De eigen bestandstypen van Pillar: de installer ruimt het bestandssoort op, maar laat de extensie
  ; ernaar verwijzen. Haal die verwijzing ook weg.
  DeleteRegKey SHELL_CONTEXT "Software\Classes\.pillar"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\.pillarantwoord"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Pillar.Write"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Pillar.Sheets"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Pillar.Slides"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Pillar.Agenda"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Pillar.Draw"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Pillar.Forms"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Pillar.Mail"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Pillar.Open"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
