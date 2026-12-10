import { useEffect, useState } from 'react'
import { Ban, Check, CheckCircle2, CircleAlert, FileText, PackageCheck, Printer, Truck } from 'lucide-react'
import { getOrderTrackingState } from '../lib/orderTracking'
import './OrderTrackingTimeline.css'

const STAGES = [
  { key: 'received', icon: FileText },
  { key: 'confirmed', icon: CheckCircle2 },
  { key: 'printing', icon: Printer },
  { key: 'dispatched', icon: Truck },
  { key: 'delivered', icon: PackageCheck },
]

export default function OrderTrackingTimeline({ status, t }) {
  const [pageVisible, setPageVisible] = useState(() => !document.hidden)
  const trackingState = getOrderTrackingState(status)

  useEffect(() => {
    const updateVisibility = () => setPageVisible(!document.hidden)
    document.addEventListener('visibilitychange', updateVisibility)
    return () => document.removeEventListener('visibilitychange', updateVisibility)
  }, [])

  if (trackingState.type === 'cancelled') {
    return (
      <section className="order-tracking order-tracking--terminal" aria-label={t('orders.tracking.cancelled')}>
        <span className="order-tracking__terminal-icon order-tracking__terminal-icon--cancelled">
          <Ban aria-hidden="true" />
        </span>
        <p>{t('orders.tracking.cancelled')}</p>
      </section>
    )
  }

  if (trackingState.type === 'rejected') {
    return (
      <section className="order-tracking order-tracking--terminal" aria-label={t('orders.tracking.rejected')}>
        <span className="order-tracking__terminal-icon order-tracking__terminal-icon--rejected">
          <CircleAlert aria-hidden="true" />
        </span>
        <p>{t('orders.tracking.rejected')}</p>
      </section>
    )
  }

  if (trackingState.type !== 'active') {
    return <p className="order-tracking__unknown">{t('orders.tracking.unavailable')}</p>
  }

  const { stageIndex } = trackingState
  const progress = (stageIndex / (STAGES.length - 1)) * 100
  const currentStage = STAGES[stageIndex]
  const isPrinting = currentStage.key === 'printing'

  return (
    <section
      className={`order-tracking${pageVisible ? ' order-tracking--visible' : ''}`}
      aria-label={t('orders.tracking.title')}
    >
      <div className="order-tracking__heading">
        <div>
          <p className="order-tracking__eyebrow">{t('orders.tracking.title')}</p>
          <h2>{t(`orders.tracking.stage.${currentStage.key}`)}</h2>
        </div>
        <span className="order-tracking__stage-count">
          {t('orders.tracking.stageCount', { current: stageIndex + 1, total: STAGES.length })}
        </span>
      </div>

      <div className="order-tracking__timeline">
        <div
          className="order-tracking__track"
          role="progressbar"
          aria-label={t('orders.tracking.title')}
          aria-valuemin={0}
          aria-valuemax={STAGES.length - 1}
          aria-valuenow={stageIndex}
          aria-valuetext={t(`orders.tracking.stage.${currentStage.key}`)}
        >
          <span
            className="order-tracking__track-fill"
            style={{ '--tracking-progress': `${progress}%` }}
          />
        </div>
        <ol className="order-tracking__stages">
          {STAGES.map(({ key, icon: StageIcon }, index) => {
            const isComplete = index < stageIndex
            const isCurrent = index === stageIndex
            return (
              <li
                key={key}
                className={`order-tracking__stage${isComplete ? ' is-complete' : ''}${isCurrent ? ' is-current' : ''}`}
                aria-current={isCurrent ? 'step' : undefined}
              >
                <span className="order-tracking__icon">
                  {isComplete
                    ? <Check aria-hidden="true" />
                    : <StageIcon aria-hidden="true" />}
                </span>
                <span className="order-tracking__label">
                  {t(`orders.tracking.stage.${key}`)}
                  {isCurrent && <span className="order-tracking__current-label">{t('orders.tracking.current')}</span>}
                </span>
              </li>
            )
          })}
        </ol>
      </div>

      <p className="order-tracking__message" role="status" aria-live="polite">
        {t(`orders.tracking.message.${currentStage.key}`)}
      </p>

      {isPrinting && (
        <div className="order-tracking__production">
          <div className="order-tracking__printer" aria-hidden="true">
            <span className="order-tracking__printer-paper" />
            <span className="order-tracking__printer-slot" />
            <Printer />
            <span className="order-tracking__heat-wave order-tracking__heat-wave--one" />
            <span className="order-tracking__heat-wave order-tracking__heat-wave--two" />
          </div>
          <div className="order-tracking__production-copy">
            <strong>{t('orders.tracking.productionTitle')}</strong>
            <span>{t('orders.tracking.productionDescription')}</span>
            <span className="order-tracking__activity" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
        </div>
      )}
    </section>
  )
}
