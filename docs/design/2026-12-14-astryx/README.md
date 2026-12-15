# Astryx · Hallmark · 21st · Hairline · Unslop 적용

## 적용

- Astryx0.7.24 core/cli/neutral, 컴파일된 noteption 테마와 실제 Core 레이아웃·타이포. 테마·밀도·모션·재료를 한 곳에서 관리. 기존 버튼은 접근성과 DOM 계약을 위해 호환 컴포넌트로 유지.
- Hallmark 앱 화면 기준으로 프로젝트 행, 저장소의 연결 작업 공간, 문서 인덱스/본문 계층 정리. 마케팅 화면·새 기능·가짜 수치 추가 없음.
- [21st Empty State / Sudharshan Pani](https://21st.dev/@sudharshanpanidev/components/empty-state): 저자가 연결한 공개 MIT 원본을 Astryx로 적응. Projects·Library에서 사용. Resizable(Preet Suthar), Empty(Cnippet)도 검토했으나 새 패널 의존성이나 장식적 빈 화면을 추가하지 않음. 21st CLI 검색은 인증 부재로 실패했고, 공개 목록·저자 원본을 사용했다. CLI check는 로컬로 정상 실행.
- Hairline 연결 허브: 사용자 선택. 엔진 원본 보존, CSP-safe 스크립트, 모션 감소·화면 밖 정지·정리 대응.
- Unslop: Damir Sokolovsky, https://heydamir.design/unslop (CC BY4.0). 장식 상태 점·불규칙 간격·과한 강조를 정리하고 실제 문서 작업 중심으로 마감.

## 검증

- Node746, Rust33, UI 검사 통과. TypeScript·Vite·Apple Silicon Tauri 빌드 통과.
- Astryx built doctor:26pass/0warn/0fail.
- Hallmark 작성 UI17파일+실제 렌더:0FAIL/0REFLEX/0WARN. 기존1/1링크·12/12필드·85/85핸들러 보존. 생성된 Astryx 테마 토큰 CSS는 :scope 문법을 root 토큰으로 인식하지 못하는 Hallmark의 정적 파서 대신 Astryx로 검증했다.
- 21st check8파일: 오류0/경고0/제안0.
- 통제된 브라우저 검증 데이터로 프로젝트·저장소·위키·치트시트, 라이트/다크, 긴 목록·문서의 키보드 스크롤, 최소1000×680, 가로 넘침 없음 확인. 실제 사용자 문서 쓰기는 하지 않음. 작은 창 문서404px. 브라우저 runtime error0.
- Hairline 실제 React: 모션 감소20프레임 변화0, 일반19변화, 설정 전환 후0변화, 화면 밖240ms SVG갱신0, 해제 리스너0/재마운트 SVG1개. 네이티브 FPS 측정은 아님.

## 범위·제한

기존 작업은 승인된 별도 스냅샷에 보존. 테스트 파일은 변경하지 않았고 연결/편집/저장/포커스 로직을 그대로 두었다. 모바일은 지원 범위가 아니며1000px이 최소 앱 너비다. 현재macOS26.6 arm64 빌드만 확인했다. 이전 WebKit, VoiceOver, WKWebView의 세밀한 프레임 지연은 미검증이다. Vite는643KB 메인 청크 경고를 출력했으며 빌드는 성공했다. 이를 숨기거나 성능 개선으로 주장하지 않는다.

[화면 비교](comparison.html) · [Hairline 원본 연구](../../../desktop/design/hairline/hairline-noteption-hub.html)


## 로컬 설치

새 빌드를 ~/Applications/noteption.app에 반영하고 실행했다. 이전 앱은 ~/Library/Application Support/noteption/releases/2026-12-14-astryx/previous-noteption.app에 보존했다. 로컬 ad-hoc 서명 strict 검증과 ZIP SHA256을 확인했다. [실제 네이티브 화면](native-app.png)은 사용자 데이터가 로드된 설치본의 프로젝트 화면이며 브라우저 검증 데이터와 구분한다. 네이티브의 모든 키보드·VoiceOver·프레임 지연까지 검증한 것은 아니다.
