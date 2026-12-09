# App updates and releases

fork의 공개 배포 버전과 기기 검증 범위는 [GitHub Releases](https://github.com/Crofl/mobile-codex-fork/releases)에서 확인하세요. 현재 fork에는 공개 릴리스가 없을 수 있으며, signing 설정 전에는 updater에서 설치할 업데이트가 제공되지 않습니다.

**설정 → 업데이트**에서 현재 버전, 배포 저장소, 시험판 포함 여부를 확인하고 **업데이트 확인**을 누릅니다. 새 버전이 있으면 다운로드 크기·릴리스 설명을 읽고 **다운로드**합니다. 진행 중 취소할 수 있고, 완료 후 **업데이트 설치**로 Android 설치 확인 화면을 엽니다. 앱을 종료하거나 기기가 다운로드를 중단하면 남은 부분 파일을 다음 실행에서 정리하며, 처음부터 다시 다운로드할 수 있습니다. 완료한 APK는 보관하고 설치 전에 다시 검증합니다.

설치 허용이 필요하면 **이 앱의 설치 허용**으로 Android 설정을 열고 직접 허용한 뒤 돌아와 설치 버튼을 누릅니다. 자동으로 권한을 켜거나 설치하지 않습니다. 대화 작업·터미널 명령·음성 입력을 마친 뒤 설치하세요. 설치/설정 화면을 열 때 휴대폰 자동 조작을 중지하고 플로팅 창을 닫습니다. 플로팅 초안은 기존 보관 정책대로 유지합니다.

## Release source

기본 조회 대상은 공개 저장소 `Crofl/mobile-codex-fork`입니다. 로그인 토큰 없이 GitHub Releases API의 최근 20개 릴리스를 확인합니다. 저장소를 `소유자/저장소` 형식으로 변경할 수 있으며, 변경하면 이전 저장소의 설치 후보를 해제합니다. 앱 시작 시에는 저장된 상태·현재 버전만 읽습니다. 사용자 요청 없이 릴리스를 조회하거나 APK를 다운로드하지 않습니다.

지원하는 APK 파일 이름 형식은 `mobile-codex-<version>-arm64.apk`입니다. 버전은 숫자로 비교하고 `alpha`, `beta`, `rc` 및 번호를 지원합니다. GitHub 자산의 `digest`에 SHA-256이 있어야 하고, 파일 크기는 2 GiB 이하여야 합니다. ZIP 묶음, 다른 아키텍처, 초안 릴리스, 해시 없는 자산은 설치 후보로 삼지 않습니다. 시험판 제외 설정이면 시험판 릴리스와 시험판 APK 이름을 모두 제외합니다. 접근 거부·조회 한도·응답 오류·적합한 자산 없음은 최신 버전이라는 뜻으로 표시하지 않습니다.

현재 공개 릴리스가 설치된 개발 버전보다 오래됐다면 그 사실을 표시합니다. 새 버전의 main 빌드에서 Publish versioned GitHub release 단계까지 성공해야 릴리스가 게시됩니다. 같은 버전이 이미 게시되어 있으면 파일을 덮어쓰지 않고 건너뜁니다.

## Verification and installation

- GitHub HTTPS와 정해진 GitHub 자산 호스트로만 다운로드하며 리디렉션도 검사합니다. 로그인 정보는 전달하지 않습니다.
- 실제 바이트 수와 SHA-256을 GitHub 자산 정보와 비교한 뒤, APK의 패키지명·증가한 versionCode·표시된 versionName·최소 Android 버전·서명 호환성을 검사합니다.
- 설치 직전에 파일 전체를 다시 읽어 같은 검증을 수행합니다. 파일이 사라지거나 변경됐다면 설치 화면을 열지 않습니다.
- 현재 서명 집합이 같거나, 단일 서명 앱의 새 APK 서명 이력에 현재 서명이 포함된 경우만 후보로 허용합니다. 예전 키로 되돌리는 것을 자동 허용하지 않습니다. 실제 APK 서명과 키 회전 권한의 최종 검증은 Android 패키지 설치 관리자가 수행합니다.
- 서명이 다르면 기존 데이터 유지 업데이트를 진행할 수 없다는 설명을 표시합니다. 앱 삭제·데이터 초기화를 실행하지 않습니다. 기존 설치와 호환되는 서명키로 빌드해야 합니다.
- 설치 파일은 앱 캐시에 보관하고, 읽기 권한을 부여한 해당 APK URI만 설치 관리자에 전달합니다. 파일 제공자는 업데이트 디렉터리만 노출합니다. 설치 화면이 열려 있는 동안 다운로드 교체·삭제·저장소 변경을 막습니다.

## Preparing a release

전용 fork release keystore로 서명한 APK만 업데이트 패키지로 준비할 수 있습니다. 기존 설치와 같은 키 또는 Android가 인정하는 올바른 키 회전이 필요합니다. Debug CI 키를 배포 키라고 간주하면 안 됩니다. 키를 생성·교체하거나 소스 저장소에 올리지 마세요. Signing 설정과 fingerprint pinning 절차는 아래 **Actions signing**을 따르세요.

```sh
python3 tools/prepare_update_release.py --build-tools "$ANDROID_HOME/build-tools/35.0.0"
```

스크립트는 Android `apksigner verify` 성공 후 `aapt2`에서 실제 앱 ID·버전·ABI를 읽고 이름 있는 APK, `.sha256`, `mobile-codex-update.json`을 `artifacts/update`에 만듭니다. JSON은 버전·크기·해시·공개 서명 인증서 지문을 기록합니다. 앱의 다운로드 검증은 GitHub 자산의 `digest`를 사용합니다.

Signing secret과 fingerprint pin이 준비된 main 빌드만 APK·체크섬·메타데이터와 대응 소스·라이선스를 버전별 GitHub Release에 게시합니다. Signing 설정 전 main 빌드는 Debug APK 및 unsigned Release APK를 **mobile-codex-test-apk** artifact로 7일간 보관하며, `apk_only` 수동 실행도 릴리스를 게시하지 않습니다. `prepare_update_release.py`는 파일 준비를, `publish_release.py`는 업로드와 게시를 담당합니다. `docs/releases/<version>.md`의 설명을 릴리스 본문 앞에 넣으므로 버전을 올릴 때 해당 문서도 함께 작성합니다.

## Actions signing

Fork ini menggunakan **kunci rilis milik pemilik fork sendiri**. Kunci upstream tidak boleh disalin atau diasumsikan kompatibel. Saat ini Secret signing belum dikonfigurasi dan `tools/release-policy.json` masih memiliki `signingCertificateSha256: []`; karena itu workflow hanya mengunggah APK uji dan **belum menerbitkan GitHub Release**.

Untuk mengaktifkan rilis resmi:

1. Buat atau tentukan satu keystore rilis khusus fork di lingkungan tepercaya. Jika aplikasi fork sudah pernah dipasang pada perangkat pengguna, kunci harus cocok dengan sertifikat instalasi tersebut agar pembaruan dapat mempertahankan data aplikasi.
2. Simpan JSON berisi `keystoreBase64`, `keyAlias`, `storePassword`, dan `keyPassword` sebagai GitHub Actions repository secret bernama **`MOBILE_CODEX_FORK_SIGNING_JSON`** (Settings → Secrets and variables → Actions). Jangan mengirim keystore, JSON, atau password melalui chat, commit, artifact, atau log.
3. Lakukan bootstrap fingerprint sertifikat pertama kali di mesin tepercaya yang memiliki Android Build Tools. Script membaca secret dari environment `MOBILE_CODEX_FORK_SIGNING_JSON`, menandatangani APK, memverifikasi sertifikat, lalu opsi `--bootstrap-pin` menulis fingerprint pertama ke `tools/release-policy.json` hanya jika daftar pin masih kosong. Tinjau dan commit perubahan fingerprint tersebut sebelum mengaktifkan publikasi.
4. Setelah pin tersedia, workflow memverifikasi setiap APK terhadap fingerprint yang dipatok. Secret hilang/salah, sertifikat tidak cocok, atau proses signing gagal akan menghentikan publikasi; tidak ada fallback ke debug key atau kunci upstream.

Contoh bentuk secret (gunakan nilai asli hanya di pengelola secret, bukan di file repo):

```json
{
  "keystoreBase64": "<base64 keystore fork>",
  "keyAlias": "<alias>",
  "storePassword": "<password keystore>",
  "keyPassword": "<password key>"
}
```

Bootstrap lokal (jalankan hanya setelah APK release dibangun dan secret dimasukkan secara aman ke environment):

```sh
python3 tools/sign_ci_apk.py --bootstrap-pin \
  --apk app/build/outputs/apk/release/app-release-unsigned.apk \
  --build-tools "$ANDROID_HOME/build-tools/35.0.0"
```

Script membuat file keystore sementara di luar checkout, membatasi aksesnya, memverifikasi tanda tangan dan alignment, lalu membersihkan file sementara. Jangan menyimpan secret atau keystore di repository. Setelah fingerprint dipatok, jalankan signing normal tanpa `--bootstrap-pin`.

## Tests and physical-device limits

자동 검사: 숫자/시험판 버전 정렬, 다른 저장소 URL·잘못된 해시·초안 제외, 스트림 크기·해시·취소, 패키지·버전·서명 정책, 모의 PackageManager의 APK 검사, 변조 후 설치 거부, 설치 중 파일 변경 방지, 다운로드 복구, FileProvider 경로 범위, 설정 변경 중 결과 경합, 명시적 설치 클릭, 진행 상태·오류 텍스트 표시. 공식 release gate에서는 서명된 APK에 `apksigner verify`와 pinned certificate 검사를 실행합니다. Signing 설정 전의 unsigned test APK는 이 release 검증을 통과한 배포 APK가 아닙니다.

실기기 미확인: 삼성 설치 허용 화면, 설치 취소·재시도, 같은 키로 서명한 두 버전 사이의 실제 업데이트와 로그인·대화 유지, 실제 서명키 회전, 다운로드 중 앱 종료·저장 공간 부족. 모의 패키지 검사 성공은 이 실기기 검증을 대체하지 않습니다.

References: [GitHub release assets](https://docs.github.com/en/rest/releases/assets), [Android PackageManager](https://developer.android.com/reference/android/content/pm/PackageManager), [Android FileProvider](https://developer.android.com/reference/androidx/core/content/FileProvider).

## Automatic releases

Push ke `main` hanya menerbitkan GitHub Release jika secret signing khusus fork tersedia, fingerprint sertifikat sudah dipatok, seluruh pemeriksaan lulus, APK berhasil ditandatangani dan diverifikasi, serta metadata dan sumber tool yang sesuai berhasil disiapkan. Jika secret belum tersedia, workflow tetap membangun APK debug dan release unsigned untuk pengujian, lalu mengunggah artifact `mobile-codex-test-apk` selama 7 hari; tahap signing, persiapan update, dan publikasi dilewati. Eksekusi `apk_only` manual juga hanya menghasilkan artifact uji.

Rilis resmi berisi APK, SHA-256, update JSON, LICENSE, notices, dan sumber developer tools yang sesuai. `tools/publish_release.py` memvalidasi aset, membuat draft, mengunggah dan memverifikasi aset, lalu memublikasikan rilis. Versi yang sudah dipublikasikan tidak ditimpa. Naikkan **`versionName` dan `versionCode`** di `app/build.gradle` (serta metadata npm yang relevan) sebelum rilis berikutnya. Pull request tidak menerbitkan rilis. Hanya GitHub Releases publik yang didukung updater tanpa autentikasi; rilis dari repository privat bukan sumber update dalam aplikasi.

## Fork release channel

Updater aplikasi fork diarahkan secara default ke repository publik `Crofl/mobile-codex-fork`. Repository upstream tetap merupakan sumber pengembangan yang terpisah; rilis upstream tidak otomatis menjadi rilis fork dan tidak boleh dianggap kompatibel secara tanda tangan. Fork memiliki versioning, release assets, dan kunci signing sendiri.

Sebelum menyatakan updater siap, pastikan GitHub Release publik fork benar-benar tersedia, berisi APK dengan nama dan metadata yang didukung updater, SHA-256 asset cocok, serta sertifikat APK cocok dengan pin `tools/release-policy.json`. Selama signing belum disiapkan, pengguna hanya dapat mengambil artifact uji dari GitHub Actions; menu updater belum memiliki rilis fork untuk diunduh.

Rollback mempertahankan data aplikasi: hentikan publikasi pada gate yang gagal dan perbaiki dengan versi lebih tinggi setelah rilis terbit. Jangan menghapus aplikasi, menurunkan format data, memaksa reset branch utama, menimpa aset rilis, atau menghapus backup migrasi sebagai jalan pintas rollback. Untuk masalah status proyek, pertahankan backup registry/sesi sebelum migrasi dan diagnosis salinannya sebelum pemulihan yang disetujui pengguna.
