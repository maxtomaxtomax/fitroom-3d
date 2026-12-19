# FitRoom 3D (가칭)

새 가구를 사기 전에 내 방에 놓아 보는 3D 미리보기 앱입니다.

- 방: 가로·세로·높이(cm)와 방 사진 → 3D 방 (바닥·벽 색을 사진에서 추출)
- 가구: 사진 + 크기 → 모양·색·크기가 반영된 3D 가구, 끌어서 이동, 모서리 손잡이로 자유 회전
- 겹침·방 밖·천장 초과를 빨간색으로 경고, 벽까지 거리 표시
- 상품 상세 글에서 치수 자동 인식
- 한국어 / 영어 (폰 언어 자동)
- 무료 = 광고, 월간·연간 구독 = 광고 제거 + AI 실물 3D 월 5개 (현재는 데모 화면)

## 구조

| 경로 | 내용 |
| --- | --- |
| `www/` | 앱 화면 전체 (HTML + Three.js). 서버 없이 폰 안에서 동작 |
| `www/vendor/` | Three.js r147 (앱에 포함되어 오프라인 동작) |
| `android/` | Capacitor 안드로이드 프로젝트 |
| `.github/workflows/android.yml` | main에 올릴 때마다 테스트용 APK 자동 빌드 |

## 폰에 테스트 설치

1. main 브랜치에 변경이 올라가면 GitHub Actions가 APK를 만듭니다 (약 5~10분).
2. 폰 브라우저에서 GitHub에 로그인한 뒤 저장소의 **Releases → latest** 에서 `FitRoom3D-test.apk` 를 받습니다.
3. "출처를 알 수 없는 앱 설치"를 허용하고 설치합니다.

## 로컬 개발 (선택)

Node 24 이상, JDK 21, Android Studio가 필요합니다.

```
npm install
npx cap sync android
npx cap open android
```

## 다음 단계

- 인앱결제(구독), 광고(AdMob) 연결
- 상품 링크를 폰에서 직접 읽기 (CapacitorHttp)
- 사진 배경 제거(ML Kit) 후 가구 앞면에 입히기
- AR로 방 크기 재기 (ARCore)
- iOS: 클라우드 맥 빌드(Codemagic 등)
