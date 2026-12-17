import { Bell, Menu } from 'lucide-react';
import './desktop-workspace-skeleton.css';

function Shape({ width = '100%', kind = '' }) {
  return (
    <span
      className={'td-dsk-shape ' + kind}
      style={{ width }}
    />
  );
}

function Rows({ count = 4, bars = false }) {
  return (
    <div className="td-dsk-rows">
      {Array.from({ length: count }, (_, i) => (
        <div className="td-dsk-row" key={i}>
          <Shape width="22%" />
          <Shape
            width={
              bars
                ? [66, 45, 72, 56, 31][i % 5] + '%'
                : '46%'
            }
            kind={bars ? 'td-dsk-bar' : ''}
          />
          <Shape width="12%" />
        </div>
      ))}
    </div>
  );
}

export default function DesktopWorkspaceSkeleton({
  isOnline,
  brand
}) {
  const message = isOnline
    ? 'Getting your workspace ready…'
    : 'Waiting for your connection…';

  return (
    <div
      className="td-dsk"
      role="status"
      aria-label={message}
    >
      <aside
        className="td-dsk-sidebar"
        inert
        aria-hidden="true"
      >
        <div className="td-dsk-brand">
          {brand}
        </div>

        <div className="td-dsk-nav">
          {Array.from({ length: 7 }, (_, i) => (
            <div
              className={
                'td-dsk-nav-item' +
                (i === 0 ? ' td-dsk-active' : '')
              }
              key={i}
            >
              <Shape
                width="18px"
                kind="td-dsk-square"
              />
              <Shape
                width={i % 2 ? '64%' : '77%'}
              />
            </div>
          ))}
        </div>
      </aside>

      <main
        className="td-dsk-main"
        inert
        aria-hidden="true"
      >
        <header className="td-dsk-topbar">
          <Menu
            size={22}
            className="td-dsk-header-icon"
          />

          <div className="td-dsk-heading">
            <strong>Dashboard</strong>
            <span>{message}</span>
          </div>

          <div className="td-dsk-search">
            <Shape width="65%" />
          </div>

          <Bell
            size={20}
            className="td-dsk-header-icon"
          />

          <Shape
            width="36px"
            kind="td-dsk-avatar"
          />
        </header>

        <div className="td-dsk-content">

          <div className="td-dsk-workday">
            <section className="td-dsk-card td-dsk-clock">
              <Shape width="24%" />

              <Shape
                width="36%"
                kind="td-dsk-large"
              />

              <div className="td-dsk-clock-bottom">
                <Shape width="30%" />
                <Shape width="25%" />
              </div>
            </section>

            <section className="td-dsk-card td-dsk-quick">
              <Shape
                width="82%"
                kind="td-dsk-quick-row"
              />
              <Shape
                width="73%"
                kind="td-dsk-quick-row"
              />
            </section>
          </div>

          <div className="td-dsk-stats">
            {Array.from({ length: 4 }, (_, i) => (
              <section
                className="td-dsk-card td-dsk-stat"
                key={i}
              >
                <div className="td-dsk-stat-head">
                  <Shape width="55%" />
                  <Shape
                    width="24px"
                    kind="td-dsk-stat-icon"
                  />
                </div>

                <Shape
                  width="38px"
                  kind="td-dsk-large"
                />

                <Shape width="52%" />
              </section>
            ))}
          </div>

          <div className="td-dsk-pair">
            <section className="td-dsk-card td-dsk-panel">
              <div className="td-dsk-panel-head">
                <Shape width="32%" />
                <Shape width="42%" />
              </div>

              <div className="td-dsk-task-space">
                <Shape
                  width="64px"
                  kind="td-dsk-avatar td-dsk-mascot"
                />
                <Shape width="34%" />
                <Shape width="58%" />
              </div>
            </section>

            <section className="td-dsk-card td-dsk-panel">
              <div className="td-dsk-panel-head">
                <Shape width="49%" />
                <Shape width="27%" />
              </div>

              <Rows count={5} bars />
            </section>
          </div>

          <div className="td-dsk-pair">
            <section className="td-dsk-card td-dsk-panel">
              <div className="td-dsk-panel-head">
                <Shape width="55%" />
                <Shape width="24%" />
              </div>

              <div className="td-dsk-attendance">
                <span className="td-dsk-ring" />

                <div className="td-dsk-attendance-lines">
                  <Shape width="100%" />
                  <Shape width="78%" />
                  <Shape width="54%" />
                </div>
              </div>

              <Shape width="72%" />
            </section>

            <section className="td-dsk-card td-dsk-panel">
              <div className="td-dsk-panel-head">
                <Shape width="43%" />
              </div>

              <Rows count={4} />
            </section>
          </div>

        </div>
      </main>
    </div>
  );
}
