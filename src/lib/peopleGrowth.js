
export const peopleHubs=[
  {
    title:"Benefits & Expenses",
    description:"Employee benefits and private expense claims.",
    tabs:[
      {id:"people.benefits",label:"Benefits"},
      {id:"people.expenses",label:"Expenses"}
    ]
  },
  {
    title:"Performance & Reviews",
    description:"Performance reviews and employee feedback.",
    tabs:[
      {id:"people.performance",label:"Performance Reviews"},
      {id:"people.feedback",label:"Feedback"}
    ]
  }
];

export function getPeopleHub(id){
  return peopleHubs.find(
    hub=>hub.tabs.some(tab=>tab.id===id)
  );
}

export function groupPeopleNavigation(groups){

  const result=[];

  for(const group of groups){

    if(group.id!=="people"){
      result.push(group);
      continue;
    }

    const visible=new Set(
      group.modules.map(module=>module.id)
    );

    const merged=group.modules.flatMap(module=>{

      const hub=getPeopleHub(module.id);

      if(!hub){
        return [{
          ...module,
          title:
            module.id==="people.learning"?"Learning Management":
            module.id==="people.recruiting"?"Recruitment":
            module.title
        }];
      }

      const tabs=hub.tabs.filter(tab=>visible.has(tab.id));

      if(module.id!==tabs[0]?.id)return [];

      return [{
        ...module,
        title:hub.title,
        description:hub.description,
        peopleHubIds:tabs.map(tab=>tab.id),
        peopleHubSearch:tabs.map(tab=>tab.label).join(" ")
      }];
    });

    const growth=merged.filter(module=>
      [
        "people.benefits",
        "people.expenses",
        "people.learning",
        "people.recruiting"
      ].includes(module.id)
    );

    const remaining=merged.filter(
      module=>!growth.includes(module)
    );

    if(remaining.length){
      result.push({
        ...group,
        modules:remaining
      });
    }

    if(growth.length){
      result.push({
        id:"people-growth",
        label:"People & Growth",
        description:"Employee benefits, expense claims, learning and recruitment.",
        modules:growth
      });
    }
  }

  return result;
}
