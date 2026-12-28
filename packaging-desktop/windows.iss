[Setup]
AppName=Goalbook
AppVersion=2.13
AppId=shix13.Goalbook
DefaultDirName={localappdata}\Programs\Goalbook
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=Goalbook-2.13-Windows-x64-Setup
SetupIconFile=..\build\icon.ico
UninstallDisplayIcon={app}\Goalbook.exe
WizardStyle=modern
DisableProgramGroupPage=yes
Compression=lzma2
SolidCompression=yes

[Files]
Source: "..\dist\Goalbook\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Goalbook"; Filename: "{app}\Goalbook.exe"
Name: "{autodesktop}\Goalbook"; Filename: "{app}\Goalbook.exe"

[Run]
Filename: "{app}\Goalbook.exe"; Description: "Open Goalbook"; Flags: nowait postinstall skipifsilent
