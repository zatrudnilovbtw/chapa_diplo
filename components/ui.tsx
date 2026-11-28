"use client";

import { BookOpen, Check, ChevronDown, X } from "lucide-react";
import { Dialog, Select } from "radix-ui";

export function number(value: number, digits = 0) {
  return Number.isFinite(value) ? new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(value) : value === Infinity ? "∞" : value === -Infinity ? "−∞" : "—";
}

export function Picker<T extends string>({ label, value, onChange, options, disabled }: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly { id: T; name: string }[];
  disabled?: boolean;
}) {
  return (
    <Select.Root value={value} onValueChange={(next) => onChange(next as T)} disabled={disabled}>
      <Select.Trigger className="picker" aria-label={label}>
        <Select.Value />
        <Select.Icon><ChevronDown size={15} /></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className="picker-menu" position="popper" sideOffset={6}>
          <Select.Viewport>
            {options.map(({ id, name }) => (
              <Select.Item className="picker-option" key={id} value={id}>
                <Select.ItemText>{name}</Select.ItemText>
                <Select.ItemIndicator><Check size={15} /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}

export function CloseDialog() {
  return <Dialog.Close className="icon-button dialog-close" aria-label="Закрыть"><X size={20} /></Dialog.Close>;
}

export function MethodDialog() {
  return (
    <Dialog.Root>
      <Dialog.Trigger className="method-button"><BookOpen size={17} /><span>Методика</span></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content method-dialog">
          <CloseDialog />
          <Dialog.Title>Методика эксперимента</Dialog.Title>
          <Dialog.Description>Модель обработки 8-битного радиолокационного изображения.</Dialog.Description>
          <section>
            <h3>Подготовка кадра</h3>
            <p>Яркость пикселя вычисляется как 0,299R + 0,587G + 0,114B. При загрузке длинная сторона ограничивается 1024 пикселями с сохранением пропорций. Прозрачные участки совмещаются с чёрным фоном.</p>
          </section>
          <section>
            <h3>Шум и фильтрация</h3>
            <p>Импульсный шум заменяет случайные пиксели на 0 или 255. Спекл-шум моделируется как I · (1 + σZ), где Z имеет стандартное нормальное распределение. Seed задаёт воспроизводимую последовательность.</p>
            <p>Медианный фильтр заменяет центр окна медианой, а на границах повторяет крайний пиксель. Например, медиана набора [11, 12, 12, 13, 14, 14, 15, 16, 255] равна <strong>14</strong>.</p>
          </section>
          <section>
            <h3>Метрики</h3>
            <p>MSE, RMSE, PSNR и SSIM сравнивают кадры с исходной яркостью до добавления искусственного шума. Если загруженный кадр уже содержит шум, эти метрики показывают величину изменений относительно него. SSIM использует гауссово окно 11 × 11 с σ = 1,5. Для изображений больше 65 536 пикселей локальные окна оцениваются с шагом 4.</p>
            <p>ENL = μ² / σ² измеряется в выделенной области. Для оценки числа независимых наблюдений нужны значения линейной интенсивности SAR. Время в приложении измеряется только для этапа фильтрации.</p>
          </section>
          <section>
            <h3>Сравнение фильтров</h3>
            <p>В каждой точке эксперимента все четыре фильтра получают один зашумлённый кадр. У гауссова фильтра σ = (размер окна − 1) / 4. Фильтр Ли использует σ спекл-шума либо условное значение 0,25 для других режимов.</p>
            <a href="https://www.cns.nyu.edu/~lcv/ssim/" target="_blank" rel="noreferrer">Метод SSIM · Zhou Wang и соавторы</a>
          </section>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
