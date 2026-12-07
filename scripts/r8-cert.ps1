param([Parameter(Mandatory)][string] $Destination)
$ErrorActionPreference = 'Stop'
$key = [System.Security.Cryptography.RSA]::Create(2048)
try {
    $request = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
        'CN=FactoryOS R8 isolated loopback', $key, [System.Security.Cryptography.HashAlgorithmName]::SHA256,
        [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $san = [System.Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
    $san.AddIpAddress([System.Net.IPAddress]::Loopback)
    $request.CertificateExtensions.Add($san.Build())
    $certificate = $request.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-5), [DateTimeOffset]::UtcNow.AddHours(6))
    [IO.File]::WriteAllText((Join-Path $Destination 'cert.pem'), $certificate.ExportCertificatePem())
    [IO.File]::WriteAllText((Join-Path $Destination 'key.pem'), $key.ExportPkcs8PrivateKeyPem())
    $certificate.Dispose()
} finally {
    $key.Dispose()
}
