import styles from './NotSavedNotice.module.css'

/** Shown in place of the preview for an item that has never been saved, so the VSE has nothing to serve. */
export function NotSavedNotice() {
  return (
    <div className={styles.root} data-visualization-not-saved="">
      <div className={styles.card}>
        <p className={styles.title}>Nothing to preview yet</p>
        <p className={styles.message}>Save this content to see it visualised here.</p>
      </div>
    </div>
  )
}
