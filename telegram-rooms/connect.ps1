$ErrorActionPreference = 'Stop'
$workerUrl = (Read-Host 'Worker URL (https://...workers.dev)').Trim().TrimEnd('/')
if ($workerUrl -notmatch '^https://[a-zA-Z0-9.-]+\.workers\.dev$') { throw 'Enter the HTTPS workers.dev address from the Visit button.' }
$token = [System.Net.NetworkCredential]::new('', (Read-Host 'BOT_TOKEN' -AsSecureString)).Password
$secret = [System.Net.NetworkCredential]::new('', (Read-Host 'WEBHOOK_SECRET' -AsSecureString)).Password
if ($secret -notmatch '^[a-zA-Z0-9_-]{32,256}$') { throw 'Use 32-256 letters, digits, underscores or hyphens for WEBHOOK_SECRET.' }
$endpoint = "https://api.telegram.org/bot$token"
try {
  $me = (Invoke-RestMethod "$endpoint/getMe").result
  $info = (Invoke-RestMethod "$endpoint/getWebhookInfo").result
  $target = "$workerUrl/telegram"
  if ($info.url -and $info.url -ne $target) { throw 'Other webhook' }
  $body = @{ url=$target; secret_token=$secret; allowed_updates=@('message','callback_query') } | ConvertTo-Json
  $response = Invoke-RestMethod "$endpoint/setWebhook" -Method Post -ContentType 'application/json' -Body $body
  if (!$response.ok -or (Invoke-RestMethod "$endpoint/getWebhookInfo").result.url -ne $target) { throw 'Failed' }
  Write-Host "Connected: https://t.me/$($me.username) - send /start"
} catch { throw 'Connection failed. Check your token and network, or whether the bot already uses another webhook.' }
