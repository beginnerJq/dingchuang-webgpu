// CPU diffuse transport for the scene assembled by bake.mjs.
// Each path is shared by daylight, sunset, and overcast accumulators.
#include <algorithm>
#include <atomic>
#include <array>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <thread>
#include <vector>
using namespace std;
struct V {
  float x=0,y=0,z=0;
  V operator+(V q)const{return {x+q.x,y+q.y,z+q.z};}
  V operator-(V q)const{return {x-q.x,y-q.y,z-q.z};}
  V operator*(V q)const{return {x*q.x,y*q.y,z*q.z};}
  V operator*(float q)const{return {x*q,y*q,z*q};}
  float operator[](int i)const{return i==0?x:i==1?y:z;}
};
float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
V norm(V a){return a*(1/sqrtf(max(1.e-14f,dot(a,a))));}
V cross(V a,V b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
V low(V a,V b){return {min(a.x,b.x),min(a.y,b.y),min(a.z,b.z)};}
V high(V a,V b){return {max(a.x,b.x),max(a.y,b.y),max(a.z,b.z)};}
struct Triangle{V a,u,v,n,rho,mid;};
struct Node{V lo={1e8,1e8,1e8},hi={-1e8,-1e8,-1e8};int begin=0,end=0,left=0,right=0,axis=0;};
vector<Triangle> scene;
vector<Node> tree;
int build(int a,int b){
  Node node;
  V l=node.lo,h=node.hi;
  for(int i=a;i<b;i++){
    auto&t=scene[i];
    node.lo=low(node.lo,low(t.a,low(t.a+t.u,t.a+t.v)));
    node.hi=high(node.hi,high(t.a,high(t.a+t.u,t.a+t.v)));
    l=low(l,t.mid);h=high(h,t.mid);
  }
  int index=tree.size();tree.emplace_back();
  if(b-a<=6){node.begin=a;node.end=b;}
  else{
    const V size=h-l;
    const int ax=node.axis=size.x>=size.y&&size.x>=size.z?0:size.y>=size.z?1:2;
    const int m=(a+b)/2;
    nth_element(scene.begin()+a,scene.begin()+m,scene.begin()+b,[&](const Triangle&t,const Triangle&u){return t.mid[ax]<u.mid[ax];});
    node.left=build(a,m);node.right=build(m,b);
  }
  tree[index]=node;
  return index;
}
struct Hit{float t=1500;V n,rho;bool hit=false;};
Hit trace(V o,V d,bool shadow=false){
  const V inv={1.f/d.x,1.f/d.y,1.f/d.z};
  Hit result;
  if(d.y<-1.e-6f&&o.y>0&&-o.y/d.y<result.t){
    result.t=-o.y/d.y;result.n={0,1,0};result.rho={.27,.26,.218};result.hit=true;
  }
  int q[64]={0},n=1;
  while(n){
    const Node&node=tree[q[--n]];
    const V a=(node.lo-o)*inv,b=(node.hi-o)*inv,lo=low(a,b),hi=high(a,b);
    if(max(max(lo.x,lo.y),max(lo.z,.002f))>min(min(hi.x,hi.y),min(hi.z,result.t)))continue;
    if(node.left){
      bool f=d[node.axis]>=0;
      q[n++]=f?node.right:node.left;q[n++]=f?node.left:node.right;
      continue;
    }
    for(int i=node.begin;i<node.end;i++){
      const Triangle&t=scene[i];
      const V p=cross(d,t.v),r=o-t.a;
      const float det=dot(p,t.u);
      if(fabsf(det)<1.e-8f)continue;
      const float u=dot(r,p)/det;
      if(u<0||u>1)continue;
      const V e=cross(r,t.u);
      const float v=dot(d,e)/det;
      if(v<0||u+v>1)continue;
      const float s=dot(t.v,e)/det;
      if(s<=.002f||s>=result.t)continue;
      result.hit=true;
      if(shadow)return result;
      result.t=s;result.n=det<0?t.n*(-1):t.n;result.rho=t.rho;
    }
  }
  return result;
}
struct RNG{
  uint32_t a;
  float sample(){a=a*1664525u+1013904223u;return float(a>>8)*(1.f/16777216.f);}
  V sphere(){float y=2*sample()-1,u=sqrtf(max(0.f,1-y*y)),p=6.2831853f*sample();return {u*cosf(p),y,u*sinf(p)};}
};
using RGB3=array<V,3>;
const V day=norm({122,374,315}),sunset=norm({-418,119,-154});
const RGB3 solar={V{3.38,2.81,2.0},V{4.2,1.76,.581},V{.68,.644,.577}};
// Units are radiance multiplied by pi, so an unoccluded Lambertian plane
// receives exactly the weighted hemispherical average after cosine convolution.
RGB3 sky(V d){
  const float y=max(0.f,d.y);
  const float glow=powf(max(0.f,dot(d,sunset)),7);
  return {V{.87,.985,1.07}*(1-.31f*y)+V{0,.06,.336}*y,
    V{.82,.425,.29}*(1-y)+V{.23,.306,.552}*y+V{.62,.249,.08}*glow,
    V{2.56,2.54,2.51}*(.65f+.525f*y)};
}
RGB3 transport(V p,V d,RNG&rng){
  RGB3 sum={};
  V weight={1,1,1};
  for(int bounce=0;bounce<=2;bounce++){
    const Hit h=trace(p,d);
    if(!h.hit){
      auto src=sky(d);
      if(d.y<0)src={V{.64,.56,.47},V{.29,.188,.164},V{.64,.64,.55}};
      for(int k=0;k<3;k++)sum[k]=sum[k]+weight*src[k];
      break;
    }
    p=p+d*h.t+h.n*.016f;
    weight=weight*h.rho;
    const float c=dot(h.n,day),s=dot(h.n,sunset);
    if(c>0&&!trace(p,day,true).hit){
      sum[0]=sum[0]+weight*solar[0]*c;
      sum[2]=sum[2]+weight*solar[2]*c;
    }
    if(s>0&&!trace(p,sunset,true).hit)sum[1]=sum[1]+weight*solar[1]*s;
    if(bounce==2)break;
    d=norm(h.n+rng.sphere());
  }
  return sum;
}
int main(int argc,char**argv){
  if(argc!=16)return 2;
  ifstream f(argv[1],ios::binary);float tri[12];
  while(f.read(reinterpret_cast<char*>(tri),sizeof tri)){
    const V a={tri[0],tri[1],tri[2]},b={tri[3],tri[4],tri[5]},c={tri[6],tri[7],tri[8]};
    const V rho={tri[9],tri[10],tri[11]};
    scene.push_back({a,b-a,c-a,norm(cross(b-a,c-a)),low(rho,{.76,.76,.76}),(a+b+c)*(1.f/3)});
  }
  if(scene.empty())return 3;
  build(0,scene.size());
  const int nr=atoi(argv[3]),hx=atoi(argv[4]),hz=atoi(argv[5]),ny=atoi(argv[6])+1,cx=atoi(argv[7]),cz=atoi(argv[8]),cy=atoi(argv[9]);
  const float inner=atof(argv[10]),ox=atof(argv[11]),oz=atof(argv[12]),iy=atof(argv[13]),oy=atof(argv[14]),base=atof(argv[15]);
  const int nx=hx*2+1,nz=hz*2+1,total=nx*ny*nz;
  auto dist=[](int i,int core,float in,float out){int s=i<0?-1:1;return s*(min(abs(i),core)*in+max(0,abs(i)-core)*out);};
  vector<uint8_t> packed(total*36);
  atomic<int> next{0};
  auto worker=[&](){
    while(true){
      int id=next.fetch_add(1);
      if(id>=total)break;
      const int i=id%nx,j=(id/nx)%ny,k=id/(nx*ny);
      V p={dist(i-hx,cx,inner,ox),base+dist(j,cy,iy,oy),dist(k-hz,cz,inner,oz)};
      RNG rng{uint32_t((id+1)*2654435761u)};
      const float phase=6.2831853f*rng.sample();
      V sh[3][4]={};
      for(int r=0;r<nr;r++){
        const float y=1-(2*r+1.f)/nr,h=sqrtf(1-y*y),a=r*2.39996323f+phase;
        const V d={cosf(a)*h,y,sinf(a)*h};
        const RGB3 col=transport(p,d,rng);
        for(int w=0;w<3;w++){
          sh[w][0]=sh[w][0]+col[w];
          for(int axis=0;axis<3;axis++)sh[w][axis+1]=sh[w][axis+1]+col[w]*(2*d[axis]);
        }
      }
      // Fold real L1 normalization and the clamped-cosine factors into
      // the coefficients. A texel stores [constant,x,y,z] for one channel.
      for(int w=0;w<3;w++)for(int channel=0;channel<3;channel++)for(int a=0;a<4;a++){
        const float v=sh[w][a][channel]/nr;
        if(!isfinite(v))abort();
        float q=a==0?v/3.f:(v/4.f+.5f);
        packed[((w*3+channel)*total+id)*4+a]=uint8_t(roundf(255*clamp(q,0.f,1.f)));
      }
    }
  };
  vector<thread> threads;
  const unsigned num=min(7u,max(1u,thread::hardware_concurrency()-1));
  for(unsigned i=0;i<num;i++)threads.emplace_back(worker);
  for(auto&t:threads)t.join();
  ofstream out(argv[2],ios::binary);
  out.write(reinterpret_cast<char*>(packed.data()),packed.size());
  return out?0:4;
}
