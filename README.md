# 기어 세팅 진단 (FPS Gear Diagnostics)

VALORANT · CS2용 감도/마우스/키보드 세팅 진단 도구입니다.

- **사이트**: https://jmc0322-creator.github.io/fps-gear-diagnosis/
- 3단계 위저드 → 스펙 시트 형태 처방전 (eDPI, 조준경 배율, 폴링레이트·LOD·Motion Sync, 쉘·무게, 자석축 튜닝, SOCD 규정)
- 하드웨어 테스트: 폴링레이트 실측, A/D 스트레이프 겹침 측정, 15초 플릭/트래킹 에임 테스트

## 구조

- `src/diagnosis.js` 진단 로직 (순수 함수)
- `src/App.jsx` 위저드 + 처방전 + 테스트 탭
- `src/testers/` 폴링·스트레이프·에임 테스터

## 개발

```bash
npm install
npm run dev      # 로컬 개발 서버
npm run build    # dist/ 에 정적 빌드
```

`main`에 푸시하면 GitHub Actions(`.github/workflows/deploy.yml`)가 빌드해서 GitHub Pages에 자동 배포합니다.
