import FullStatistics from '@/components/FullStatistics';
export default async function Page({searchParams}){const query=await searchParams;return <FullStatistics category={['zones','cities','problems','cancelReasons','rescuers'].includes(query.category)?query.category:'zones'} from={query.from} to={query.to}/>;}
