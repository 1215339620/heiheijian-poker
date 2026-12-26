import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

interface LandscapeContextValue {
  /** 是否为手机/小屏设备 */
  isMobile: boolean;
  /** 当前是否处于紧凑横屏牌桌模式（原生手机横屏 或 竖屏自动旋转90°横屏） */
  isCompactLandscape: boolean;
  /** 是否正在通过 CSS 90° 旋转模拟横屏（用户手机当前竖着拿或锁了竖屏） */
  isRotatedLandscape: boolean;
  /** 手机端是否开启自动强制横屏（默认开启） */
  forceLandscape: boolean;
  /** 切换手机自动横屏/竖屏 */
  toggleForceLandscape: () => void;
  /** 临时暂停旋转（例如在 CSS 旋转横屏下需要弹系统键盘手打中文昵称时） */
  setSuspendRotation: (suspend: boolean) => void;
  /** 请求浏览器原生全屏 + 横屏锁定（Android Chrome 支持） */
  requestNativeLandscape: () => Promise<void>;
  /** 当前有效逻辑舞台宽度（px） */
  stageWidth: number;
  /** 当前有效逻辑舞台高度（px） */
  stageHeight: number;
}

const LandscapeContext = createContext<LandscapeContextValue>({
  isMobile: false,
  isCompactLandscape: false,
  isRotatedLandscape: false,
  forceLandscape: true,
  toggleForceLandscape: () => {},
  setSuspendRotation: () => {},
  requestNativeLandscape: async () => {},
  stageWidth: 1024,
  stageHeight: 768,
});

export function useLandscape() {
  return useContext(LandscapeContext);
}

function readViewport() {
  if (typeof window === 'undefined') {
    return { w: 1280, h: 800, isPhysicalPortrait: false };
  }
  // 使用 layout viewport (innerWidth/innerHeight) + screen.orientation 避免手机弹出输入法键盘时屏幕突然旋转
  const w = Math.round(window.innerWidth);
  const h = Math.round(window.innerHeight);

  let isPhysicalPortrait = h > w;
  try {
    const orientType = window.screen?.orientation?.type;
    if (orientType) {
      isPhysicalPortrait = orientType.startsWith('portrait');
    } else if (window.matchMedia) {
      isPhysicalPortrait = window.matchMedia('(orientation: portrait)').matches;
    }
  } catch {
    // fallback to h > w
  }

  return { w, h, isPhysicalPortrait };
}

export const LandscapeShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [vp, setVp] = useState(readViewport);
  const [forceLandscape, setForceLandscape] = useState(true);
  const [suspendRotation, setSuspendRotation] = useState(false);

  useEffect(() => {
    const update = () => setVp(readViewport());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.screen?.orientation?.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.screen?.orientation?.removeEventListener?.('change', update);
    };
  }, []);

  // 判断是否为手机端（短边 <= 560px）
  const isMobile = Math.min(vp.w, vp.h) <= 560;
  const isRotatedLandscape =
    isMobile && forceLandscape && !suspendRotation && vp.isPhysicalPortrait && vp.h >= vp.w;
  const isCompactLandscape = isRotatedLandscape || (vp.w > vp.h && vp.h <= 560);

  const stageWidth = isRotatedLandscape ? vp.h : vp.w;
  const stageHeight = isRotatedLandscape ? vp.w : vp.h;

  const toggleForceLandscape = useCallback(() => {
    setForceLandscape((prev) => !prev);
  }, []);

  const requestNativeLandscape = useCallback(async () => {
    try {
      const docEl = document.documentElement;
      if (!document.fullscreenElement && docEl.requestFullscreen) {
        await docEl.requestFullscreen();
      }
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (type: string) => Promise<void>;
      };
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
    } catch {
      // iOS Safari 等不支持编程锁屏的浏览器会静默回退到我们的 CSS 自动横屏
    }
  }, []);

  const ctxValue = useMemo<LandscapeContextValue>(
    () => ({
      isMobile,
      isCompactLandscape,
      isRotatedLandscape,
      forceLandscape,
      toggleForceLandscape,
      setSuspendRotation,
      requestNativeLandscape,
      stageWidth,
      stageHeight,
    }),
    [
      isMobile,
      isCompactLandscape,
      isRotatedLandscape,
      forceLandscape,
      toggleForceLandscape,
      requestNativeLandscape,
      stageWidth,
      stageHeight,
    ]
  );

  return (
    <LandscapeContext.Provider value={ctxValue}>
      <div className="fixed inset-0 bg-[#061c17] overflow-hidden">
        <div
          style={
            isRotatedLandscape
              ? {
                  position: 'fixed',
                  width: `${vp.h}px`,
                  height: `${vp.w}px`,
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%) rotate(90deg)',
                  transformOrigin: 'center center',
                }
              : {
                  width: '100%',
                  height: '100%',
                }
          }
          className="overflow-hidden relative"
        >
          {children}
        </div>
      </div>
    </LandscapeContext.Provider>
  );
};
