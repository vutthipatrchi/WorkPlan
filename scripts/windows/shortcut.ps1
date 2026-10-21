$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$shell = New-Object -ComObject WScript.Shell
$desktop = [Environment]::GetFolderPath('Desktop')
$link = $shell.CreateShortcut((Join-Path $desktop 'BA Dayplan.lnk'))
$link.TargetPath = Join-Path $root 'Start-BA-Dayplan.cmd'
$link.WorkingDirectory = $root
$link.IconLocation = Join-Path $root 'frontend\public\icons\app.ico'
$link.Description = 'BA Dayplan - local workspace with ChatGPT plan'
$link.Save()
Write-Host 'Created BA Dayplan shortcut on Desktop.'
