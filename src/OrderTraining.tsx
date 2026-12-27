import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowLeftRight, Check, CircleHelp, Hand, RotateCcw, Shuffle, Trophy, Undo2, X } from "lucide-react";
import { shuffleNumbers, swapNumbers } from "./arena-training";

type Drag = { source: number; target: number | null; x: number; y: number };
type PointerStart = { index: number; x: number; y: number; id: number };

export function OrderTraining() {
  const [numbers, setNumbers] = useState(shuffleNumbers);
  const [selected, setSelected] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [history, setHistory] = useState<number[][]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [lastSwap, setLastSwap] = useState<number[]>([]);
  const [announcement, setAnnouncement] = useState("拖动一个数字到另一个数字上，放开即可交换。也可以依次点击两个数字。");
  const board = useRef<HTMLDivElement>(null);
  const pointerStart = useRef<PointerStart | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const correct = numbers.filter((number, index) => number === index + 1).length;
  const solved = correct === 10;
  const source = drag?.source ?? selected;
  const target = drag ? drag.target : hovered;
  const hasTarget = source !== null && target !== null && source !== target;

  function cancel() {
    if (pointerStart.current || dragRef.current) suppressClick.current = true;
    pointerStart.current = null;
    dragRef.current = null;
    setDrag(null);
    setSelected(null);
    setHovered(null);
  }

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        cancel();
        setAnnouncement("已取消选择，数字保持原位。");
      }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);

  function swap(first: number, second: number) {
    cancel();
    if (first === second || solved) return;
    const next = swapNumbers(numbers, first, second);
    setHistory(previous => [...previous, numbers]);
    setNumbers(next);
    setLastSwap([first, second]);
    const placed = [first, second].filter(index => next[index] === index + 1).map(index => next[index]);
    setAnnouncement(next.every((number, index) => number === index + 1)
      ? "太棒了！1 到 10 全部排好啦。"
      : `已把 ${numbers[first]} 放到第 ${second + 1} 格，与 ${numbers[second]} 交换。${placed.length ? `${placed.join("、")} 已归位！` : `${numbers[first]} 还没有归位，再试试其他位置。`}`);
  }

  function select(index: number, clickCount: number) {
    if (suppressClick.current) {
      suppressClick.current = false;
      if (clickCount > 0) return;
    }
    if (selected === null) {
      setSelected(index);
      setLastSwap([]);
      setAnnouncement(`已选中 ${numbers[index]}。点击另一个数字交换，或再次点击 ${numbers[index]} 取消。`);
    } else if (selected === index) {
      cancel();
      setAnnouncement("已取消选择，数字保持原位。");
    } else swap(selected, index);
  }

  function targetAt(x: number, y: number) {
    const slot = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-order-index]");
    return slot && board.current?.contains(slot) ? Number(slot.dataset.orderIndex) : null;
  }

  function start(event: ReactPointerEvent<HTMLButtonElement>, index: number) {
    if (event.button !== 0 || !event.isPrimary || solved) return;
    suppressClick.current = false;
    pointerStart.current = { index, x: event.clientX, y: event.clientY, id: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: ReactPointerEvent<HTMLButtonElement>) {
    const initial = pointerStart.current;
    if (!initial || initial.id !== event.pointerId) return;
    if (!dragRef.current && Math.hypot(event.clientX - initial.x, event.clientY - initial.y) < 7) return;
    const next = { source: initial.index, target: targetAt(event.clientX, event.clientY), x: event.clientX, y: event.clientY };
    dragRef.current = next;
    setSelected(null);
    setLastSwap([]);
    setDrag(next);
  }

  function drop(event: ReactPointerEvent<HTMLButtonElement>) {
    if (pointerStart.current?.id !== event.pointerId) return;
    const active = dragRef.current;
    pointerStart.current = null;
    if (active) {
      suppressClick.current = true;
      const destination = targetAt(event.clientX, event.clientY);
      if (destination !== null && destination !== active.source) swap(active.source, destination);
      else {
        cancel();
        setAnnouncement("没有放到其他数字上，数字保持原位。再拖一次试试。");
      }
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function reset() {
    cancel(); setNumbers(shuffleNumbers()); setHistory([]); setLastSwap([]);
    setAnnouncement("新的顺序准备好了，开始排序吧。");
  }

  return <div className="arena-card arena-order-card">
    <div className="arena-card-heading"><div><div className="arena-eyebrow">PICK · SWAP · PUT IN ORDER</div><h2>让数字排排队</h2><p>从小到大，把打乱的 1–10 重新排好。</p></div><div className="arena-stat"><ArrowLeftRight size={18} /><strong>{history.length}</strong><span>次交换</span></div></div>
    <div className="arena-order-guide"><span><Hand size={18} /> 拖到另一个数字上，放开交换；也可以点选两个数字</span><span><strong>{correct}</strong> / 10 已归位</span></div>
    <div className={`arena-order-stage ${solved ? "is-solved" : ""} ${source !== null ? "has-selection" : ""}`}>
      <div className={`arena-placement-prompt ${hasTarget ? "has-target" : ""}`} aria-live="polite">
        {solved ? <><Trophy size={20} /><span>全部归位，做得好！</span></>
          : hasTarget ? <><ArrowLeftRight size={20} /><span>{drag ? "放开鼠标或手指：" : "点击交换："}<strong>{numbers[source!]}</strong> 放到<strong>第 {target! + 1} 格</strong>，与 <strong>{numbers[target!]}</strong> 交换</span></>
          : source !== null ? <><Hand size={20} /><span>已拿起 <strong>{numbers[source]}</strong>，请选择要交换的位置</span></>
          : <><Hand size={20} /><span>拿起一个数字，拖到想交换的位置</span></>}
      </div>
      <div className="arena-number-grid" ref={board} aria-label="数字排序区域">
        {numbers.map((number, index) => {
          const isSource = source === index;
          const isTarget = hasTarget && target === index;
          const isPlaced = number === index + 1;
          return <div className={`arena-number-slot ${isTarget ? "is-drop-target" : ""} ${isSource ? "is-source" : ""}`} data-order-index={index} key={index}>
            <span className="arena-slot-label">第 {index + 1} 格</span>
            <button className={`arena-number ${isPlaced ? "is-placed" : ""} ${isSource ? "is-selected" : ""} ${drag && isSource ? "is-dragging" : ""} ${isTarget ? "is-drop-target" : ""} ${lastSwap.includes(index) ? "just-swapped" : ""}`}
              aria-label={`位置 ${index + 1}，数字 ${number}${isPlaced ? "，已归位" : ""}`} aria-pressed={isSource} disabled={solved}
              onPointerDown={event => start(event, index)} onPointerMove={move} onPointerUp={drop}
              onPointerCancel={() => { if (dragRef.current) setAnnouncement("拖动已取消，数字保持原位。"); cancel(); }}
              onLostPointerCapture={() => { if (pointerStart.current) cancel(); }}
              onPointerEnter={() => { if (!dragRef.current) setHovered(index); }} onPointerLeave={() => { if (!dragRef.current) setHovered(null); }}
              onFocus={() => setHovered(index)} onBlur={() => setHovered(null)} onClick={event => select(index, event.detail)}>
              <span className="arena-number-value">{isTarget ? numbers[source!] : number}</span>
              {isPlaced && !isTarget && <Check size={14} />}
            </button>
            <span className={`arena-slot-feedback ${isTarget ? "is-target" : ""}`}>{isTarget ? `与 ${number} 交换` : isSource ? "已拿起" : isPlaced ? "已归位 ✓" : "待归位"}</span>
          </div>;
        })}
      </div>
      <div className="arena-order-legend"><span><i /> 已归位</span><span><i /> 放置位置</span>{source !== null && !drag && <button onClick={() => { cancel(); setAnnouncement("已取消选择。"); }}><X size={13} />取消选择</button>}</div>
    </div>
    <div className="arena-order-progress"><span>排序进度</span><div role="progressbar" aria-label="数字归位进度" aria-valuemin={0} aria-valuemax={10} aria-valuenow={correct}><span style={{ width: `${correct * 10}%` }} /></div><strong>{correct * 10}%</strong></div>
    <div className="arena-card-bottom"><div className={`arena-feedback ${solved ? "is-success" : ""}`} role="status">{solved ? <Trophy size={18} /> : <CircleHelp size={18} />}<span>{announcement}</span></div><div className="arena-actions"><button className="arena-secondary" disabled={history.length === 0} onClick={() => { cancel(); setNumbers(history[history.length - 1]); setHistory(previous => previous.slice(0, -1)); setLastSwap([]); setAnnouncement("已撤销上一次交换。"); }}><Undo2 size={16} />撤销</button><button className="arena-primary" onClick={reset}>{solved ? <RotateCcw size={17} /> : <Shuffle size={17} />}{solved ? "再玩一次" : "重新打乱"}</button></div></div>
    {drag && <div className="arena-drag-ghost" aria-hidden="true" style={{ left: drag.x, top: drag.y }}>{numbers[drag.source]}</div>}
  </div>;
}
