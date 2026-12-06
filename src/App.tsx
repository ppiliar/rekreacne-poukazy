import { useCallback, useState } from 'react'
import { Tooltip } from 'radix-ui'
import { AppProvider } from './context/AppContext'
import { AppToast } from './components/ui/AppToast'
import { AppConfirmDialog } from './components/ui/AppConfirmDialog'
import { Zamestnanci } from './components/Zamestnanci'
import { ZamestnanciAdd } from './components/ZamestnanciAdd'
import { ZamestnanciEdit } from './components/ZamestnanciEdit'
import { Doklady } from './components/Doklady'
import { DokladyAdd } from './components/DokladyAdd'
import { DokladyEdit } from './components/DokladyEdit'
import { SportDoklady } from './components/SportDoklady'
import { SportDokladyAdd } from './components/SportDokladyAdd'
import { SportDokladyEdit } from './components/SportDokladyEdit'
import { Reports } from './components/Reports'
import type { DokladEditPayload, ViewName } from './types/models'

export default function App() {
  const [currentComponent, setCurrentComponent] = useState<ViewName>('Zamestnanci')
  const [componentData, setComponentData] = useState<unknown>(null)

  const handleSwitch = useCallback((componentName: ViewName, data: unknown = null) => {
    setCurrentComponent(componentName)
    setComponentData(data)
  }, [])

  const renderView = () => {
    switch (currentComponent) {
      case 'Zamestnanci':
        return <Zamestnanci onSwitch={handleSwitch} />
      case 'ZamestnanciAdd':
        return <ZamestnanciAdd onSwitch={handleSwitch} />
      case 'ZamestnanciEdit':
        return <ZamestnanciEdit compData={componentData as number | string | undefined} onSwitch={handleSwitch} />
      case 'Doklady':
        return <Doklady compData={componentData as number | string | undefined} onSwitch={handleSwitch} />
      case 'DokladyAdd':
        return <DokladyAdd compData={componentData as number | string | undefined} onSwitch={handleSwitch} />
      case 'DokladyEdit':
        return <DokladyEdit compData={componentData as DokladEditPayload | undefined} onSwitch={handleSwitch} />
      case 'SportDoklady':
        return <SportDoklady compData={componentData as number | string | undefined} onSwitch={handleSwitch} />
      case 'SportDokladyAdd':
        return <SportDokladyAdd compData={componentData as number | string | undefined} onSwitch={handleSwitch} />
      case 'SportDokladyEdit':
        return <SportDokladyEdit compData={componentData as DokladEditPayload | undefined} onSwitch={handleSwitch} />
      case 'Reports':
        return <Reports onSwitch={handleSwitch} />
    }
  }

  return (
    <AppProvider>
      <Tooltip.Provider delayDuration={250}>
        <div className="app-container">
          <AppToast />
          <AppConfirmDialog />
          {renderView()}
        </div>
      </Tooltip.Provider>
    </AppProvider>
  )
}
