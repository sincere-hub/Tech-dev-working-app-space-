import fs from "node:fs";
import {workplaceGroups,canAccessWorkplaceModule} from "../src/lib/workplaceModules.js";
function buildCatalog(groups,access){

  const core=[
    ['overview','Dashboard','dashboard,home,clock in,clock out'],
    ['tasks','Tasks','my tasks,task board,assignments'],
    ['attendance','Time & Attendance','attendance,time records,team time records'],
    ['leave','Shifts & Leave','leave,shifts,holiday,weekend'],
    ['payslips','Payslips','payroll,payslip'],
    ['notices','Company Notices','notices,announcements'],
    ['activity','Company activity','activity'],
    ['profile','Profile','account,settings,profile'],
    ['suite','Workplace tools','menu,workspace tools'],
    ['insights','Reports & insights','analytics,reports'],
    ['manager','Manager tools','management,manager tools']
  ];

  const aliases={
    'collaboration.docs':
      'knowledge hub,documents,document library,docs,wiki,company wiki',

    'people.directory':
      'employee directory,staff directory,people,colleagues',

    'culture.feedback':
      'employee feedback,feedback and survey,feedback & survey',

    'culture.surveys':
      'employee survey,surveys,feedback and survey',

    'people.benefits':
      'benefits and expenses,benefits',

    'people.expenses':
      'expenses,expense claims',

    'people.performance':
      'performance and reviews,performance reviews',

    'platform.blueprint':
      'blueprint,live blueprint',

    'culture.social':
      'social network,internal social network',

    'people.onboarding':
      'onboarding journeys'
  };

  return Object.fromEntries(
    ['employee','manager','admin'].map(role=>[
      role,
      [
        ...core.filter(([id])=>
          !['manager','insights'].includes(id)||
          role!=='employee'
        ).map(([id,title,terms])=>({
          id,
          title,
          view:id,
          moduleId:'',
          group:'Core workspace',
          aliases:terms
        })),

        ...groups.flatMap(g=>
          g.modules.filter(m=>
            m.id!=='culture.perks'&&
            access(m.id,role)
          ).map(m=>({
            id:m.id,
            title:m.title,
            group:g.label,
            aliases:aliases[m.id]||'',

            view:m.nativeView&&
              !['directory','search'].includes(m.nativeView)
              ?m.nativeView:'suite',

            moduleId:m.nativeView&&
              !['directory','search'].includes(m.nativeView)
              ?'':m.id
          }))
        )
      ]
    ])
  );
}
const data=JSON.stringify(buildCatalog(workplaceGroups,canAccessWorkplaceModule));
for(const p of ["src/lib/mochiCatalog.js","supabase/functions/mochi-chat/workspaceCatalog.ts"])fs.writeFileSync(p,"export const mochiCatalog="+data+";\n");
